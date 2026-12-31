const { ethers } = require('ethers');
const abi = require('../abi/MedicalRecordRegistry.json');
const { fail } = require('./http');

let cached;
function registry() {
  if (cached) return cached;
  if (!ethers.isAddress(process.env.CONTRACT_ADDRESS || '')) throw fail(503, 'Chưa cấu hình CONTRACT_ADDRESS');
  const chainId = Number(process.env.CHAIN_ID) || 31337;
  // staticNetwork: node tắt thì báo lỗi ngay, không thử kết nối lại mãi
  const provider = new ethers.JsonRpcProvider(process.env.RPC_URL, chainId, { staticNetwork: true });
  cached = { provider, contract: new ethers.Contract(process.env.CONTRACT_ADDRESS, abi, provider) };
  return cached;
}

async function call(fn) {
  try { return await fn(registry()); }
  catch (e) {
    if (e.status) throw e;
    console.error('[chain]', e.shortMessage || e.message);
    throw fail(503, 'Không đọc được blockchain, hãy kiểm tra node và địa chỉ contract');
  }
}

const hasAccess = async (patient, doctor) =>
  !!patient && !!doctor && call(({ contract }) => contract.hasAccess(patient, doctor));
const hasEmergency = async (patient, doctor) =>
  !!patient && !!doctor && call(({ contract }) => contract.hasEmergency(patient, doctor));
const getGrant = async (patient, doctor) => {
  const [active, expiresAt] = await call(({ contract }) => contract.getGrant(patient, doctor));
  return { active, expiresAt: Number(expiresAt) };
};
const getRecord = async (recordId) => {
  const record = await call(({ contract }) => contract.getRecord(recordId));
  return {
    patient: record.patient,
    doctor: record.doctor,
    fileHash: record.fileHash,
    previousId: Number(record.previousId),
  };
};

async function getChainEvents() {
  return call(async ({ provider, contract }) => {
    const [blockNumber, adminAddress, logs] = await Promise.all([
      provider.getBlockNumber(),
      contract.admin(),
      provider.getLogs({
        address: contract.target,
        fromBlock: 0,
        toBlock: 'latest',
      }),
    ]);

    const blockCache = new Map();
    const txCache = new Map();

    const getBlockInfo = async (num) => {
      if (!blockCache.has(num)) blockCache.set(num, await provider.getBlock(num));
      return blockCache.get(num);
    };
    const getTxInfo = async (hash) => {
      if (!txCache.has(hash)) txCache.set(hash, await provider.getTransaction(hash));
      return txCache.get(hash);
    };

    const events = [];
    for (const log of logs) {
      let parsed;
      try {
        parsed = contract.interface.parseLog(log);
      } catch {
        continue;
      }
      if (!parsed) continue;
      const [block, tx] = await Promise.all([
        getBlockInfo(log.blockNumber),
        getTxInfo(log.transactionHash),
      ]);
      const args = {};
      parsed.fragment.inputs.forEach((inp, idx) => {
        const val = parsed.args[idx];
        args[inp.name] = typeof val === 'bigint' ? val.toString() : val;
      });
      events.push({
        event: parsed.name,
        blockNumber: log.blockNumber,
        logIndex: log.index,
        txHash: log.transactionHash,
        from: tx?.from || null,
        timestamp: block?.timestamp ? new Date(Number(block.timestamp) * 1000).toISOString() : null,
        args,
      });
    }

    events.sort((a, b) => b.blockNumber - a.blockNumber || b.logIndex - a.logIndex);

    return {
      contractAddress: contract.target,
      adminAddress,
      chainId: Number(process.env.CHAIN_ID) || 31337,
      blockNumber,
      events,
    };
  });
}

async function getEventByTx(txHash, eventName) {
  if (!/^0x[0-9a-fA-F]{64}$/.test(String(txHash))) throw fail(400, 'Mã giao dịch không hợp lệ');
  const receipt = await call(({ provider }) => provider.getTransactionReceipt(txHash));
  if (!receipt) throw fail(404, 'Không tìm thấy giao dịch trên blockchain');
  const { contract } = registry();
  const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
  for (const log of receipt.logs) {
    if (!same(log.address, contract.target)) continue;
    let event;
    try {
      event = contract.interface.parseLog(log);
    } catch {
      continue;
    }
    if (event?.name === eventName) {
      return {
        args: event.args,
        from: receipt.from,
        blockNumber: receipt.blockNumber,
        status: receipt.status,
      };
    }
  }
  throw fail(404, `Không tìm thấy sự kiện ${eventName} trong giao dịch này`);
}

/**
 * Kiểm tra giao dịch: thành công, đúng contract, đúng người gửi, có đúng sự kiện.
 * @param from ví phải là người ký
 * @param expected các tham số sự kiện phải khớp, ví dụ { patient, doctor }
 * @returns tham số của sự kiện tìm được
 */
async function verifyEvent(txHash, eventName, from, expected) {
  if (!/^0x[0-9a-fA-F]{64}$/.test(String(txHash))) throw fail(400, 'Mã giao dịch không hợp lệ');
  if (!from) throw fail(400, 'Tài khoản chưa liên kết ví');
  const receipt = await call(({ provider }) => provider.getTransactionReceipt(txHash));
  if (!receipt) throw fail(400, 'Không tìm thấy giao dịch trên chuỗi');
  if (receipt.status !== 1) throw fail(400, 'Giao dịch đã thất bại');
  const { contract } = registry();
  const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
  if (!same(receipt.from, from)) throw fail(400, 'Giao dịch không do ví của bạn ký');
  for (const log of receipt.logs) {
    if (!same(log.address, contract.target)) continue;
    const event = contract.interface.parseLog(log);
    if (event?.name === eventName && Object.entries(expected).every(([k, v]) => same(event.args[k], v))) return event.args;
  }
  throw fail(400, 'Nội dung giao dịch không khớp');
}

module.exports = {
  registry,
  hasAccess,
  hasEmergency,
  getGrant,
  getRecord,
  verifyEvent,
  getChainEvents,
  getEventByTx,
};
