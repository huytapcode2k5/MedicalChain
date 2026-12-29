// Deploy contract và chép ABI sang server, client.
// Dùng: npm run deploy (mạng Hardhat cục bộ) hoặc npm run deploy:sepolia
const fs = require('fs');
const path = require('path');
const { ethers, network, artifacts } = require('hardhat');

async function main() {
  const [admin] = await ethers.getSigners();
  const contract = await ethers.deployContract('MedicalRecordRegistry');
  await contract.waitForDeployment();
  const address = await contract.getAddress();

  const { abi } = await artifacts.readArtifact('MedicalRecordRegistry');
  for (const app of ['server', 'client']) {
    const dir = path.join(__dirname, '..', '..', app, 'src', 'abi');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'MedicalRecordRegistry.json'), JSON.stringify(abi, null, 2) + '\n');
  }

  console.log(`Mạng: ${network.name}`);
  console.log(`Ví admin (người deploy): ${admin.address}`);
  console.log(`\nserver/.env  CONTRACT_ADDRESS=${address}`);
  console.log(`client/.env  VITE_CONTRACT_ADDRESS=${address}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
