import { useState } from 'react';
import { BrowserProvider, Contract } from 'ethers';
import abi from '../abi/MedicalRecordRegistry.json';
import { api } from '../api/client';
import { useAuth } from '../contexts/AuthContext';

const CHAIN_ID = Number(import.meta.env.VITE_CHAIN_ID) || 31337;
const ERRORS = {
  NotAdmin: 'Ví này không phải ví quản trị',
  NotDoctor: 'Bác sĩ chưa được duyệt trên blockchain',
  NoAccess: 'Bạn không có quyền với bệnh nhân này',
  InvalidExpiry: 'Thời hạn đã qua',
  GrantNotFound: 'Quyền này không còn trên blockchain',
  RecordExists: 'Hồ sơ này đã được ghi',
  InvalidPreviousRecord: 'Phiên bản trước không hợp lệ',
};

function explain(e) {
  const inner = e?.info?.error || e?.error || e;
  if (e.code === 'ACTION_REJECTED' || inner?.code === 4001) return 'Bạn đã từ chối ký giao dịch';
  if (inner?.code === 4100) return 'Tài khoản MetaMask hiện tại chưa được cấp quyền cho localhost:5173. Hãy mở MetaMask và bật kết nối cho tài khoản này';
  if (inner?.code === -32002) return 'MetaMask đang có yêu cầu chờ xử lý. Hãy mở MetaMask để xác nhận hoặc hủy trước';
  return ERRORS[e.revert?.name] || inner?.message || e.shortMessage || e.message;
}

async function ensureChain(ethereum) {
  const chainId = '0x' + CHAIN_ID.toString(16);
  if (Number(await ethereum.request({ method: 'eth_chainId' })) === CHAIN_ID) return;
  try {
    await ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId }] });
  } catch (e) {
    if (e.code !== 4902 || CHAIN_ID !== 31337) throw e;
    await ethereum.request({ method: 'wallet_addEthereumChain', params: [{ chainId, chainName: 'Hardhat Local',
      rpcUrls: ['http://127.0.0.1:8545'], nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 } }] });
  }
}

// Lấy contract đã gắn với ví của tài khoản đang đăng nhập
export async function getContract(wallet) {
  if (!window.ethereum) throw new Error('Chưa cài đặt MetaMask trên trình duyệt');
  if (!import.meta.env.VITE_CONTRACT_ADDRESS) throw new Error('Chưa cấu hình VITE_CONTRACT_ADDRESS');
  if (!wallet) throw new Error('Bạn chưa liên kết ví, hãy vào Hồ sơ cá nhân');
  await ensureChain(window.ethereum);
  const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
  const match = accounts?.find((a) => a.toLowerCase() === wallet.toLowerCase());
  if (!match) {
    throw new Error(`Hãy chuyển MetaMask (hoặc bật kết nối cho) ví ${wallet.slice(0, 6)}…${wallet.slice(-4)}`);
  }
  const signer = await new BrowserProvider(window.ethereum).getSigner(match);
  return new Contract(import.meta.env.VITE_CONTRACT_ADDRESS, abi, signer);
}

// Giao dịch đã lên chuỗi nhưng chưa báo được cho server thì giữ lại để gửi sau
const key = (userId) => `pendingTx:${userId}`;
const readPending = (userId) => JSON.parse(localStorage.getItem(key(userId)) || '[]');
const writePending = (userId, list) => localStorage.setItem(key(userId), JSON.stringify(list));
const drop = (userId, txHash) => writePending(userId, readPending(userId).filter((p) => p.body.txHash !== txHash));

async function save(userId, item) {
  try {
    const res = await api(item.path, item.method, item.body);
    drop(userId, item.body.txHash);
    return res;
  } catch (e) {
    if (e.status >= 400 && e.status < 500 && e.status !== 401) drop(userId, item.body.txHash); // server từ chối hẳn
    throw e;
  }
}
export async function resendPending(userId) {
  for (const item of readPending(userId)) await save(userId, item).catch(console.error);
}

/**
 * Gửi giao dịch rồi báo server.
 * run('grantAccess', [doctor, exp], { path, method, body }) → server nhận thêm txHash trong body.
 */
export function useTx() {
  const { user } = useAuth();
  const [tx, setTx] = useState({ step: null });
  const busy = ['sign', 'mine', 'save'].includes(tx.step);

  const run = async (fn, args, request) => {
    let hash;
    setTx({ step: 'sign' });
    try {
      const contract = await getContract(user.wallet);
      await contract[fn].staticCall(...args); // chạy thử để báo lỗi rõ ràng trước khi ký
      let overrides = {};
      if (CHAIN_ID === 31337) {
        const [est, fee] = await Promise.all([
          contract[fn].estimateGas(...args),
          contract.runner.provider.getFeeData(),
        ]);
        const minPriority = 1000000000n; // 1 Gwei
        const minMaxFee = 5000000000n; // 5 Gwei
        const maxPriorityFeePerGas =
          fee.maxPriorityFeePerGas && fee.maxPriorityFeePerGas > minPriority
            ? fee.maxPriorityFeePerGas
            : minPriority;
        const maxFeePerGas =
          fee.maxFeePerGas && fee.maxFeePerGas > minMaxFee
            ? fee.maxFeePerGas
            : minMaxFee;
        overrides = {
          gasLimit: (est * 12n) / 10n,
          maxFeePerGas,
          maxPriorityFeePerGas,
        };
      }
      const sent = await contract[fn](...args, overrides);
      hash = sent.hash;
      setTx({ step: 'mine', hash });
      await sent.wait();
      const item = { path: request.path, method: request.method || 'POST', body: { ...request.body, txHash: hash } };
      writePending(user.id, [...readPending(user.id), item]);
      setTx({ step: 'save', hash });
      const res = await save(user.id, item);
      setTx({ step: 'done', hash, message: res.message });
      return true;
    } catch (e) {
      const kept = hash && readPending(user.id).some((p) => p.body.txHash === hash);
      setTx({ step: 'error', hash, message: kept
        ? 'Giao dịch đã lên blockchain nhưng server chưa lưu được. Mở lại trang này để gửi lại.' : explain(e) });
      return false;
    }
  };
  return { tx, busy, run };
}
