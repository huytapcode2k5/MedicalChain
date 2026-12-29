const { expect } = require('chai');
const { ethers } = require('hardhat');
const { loadFixture, time } = require('@nomicfoundation/hardhat-network-helpers');

const HASH = ethers.sha256(ethers.toUtf8Bytes('file 1'));
const HASH2 = ethers.sha256(ethers.toUtf8Bytes('file 2'));
const HOUR = 3600;

describe('MedicalRecordRegistry', () => {
  // doctor đã duyệt, chưa được cấp quyền; stranger là ví không có vai trò
  async function deploy() {
    const [admin, doctor, doctor2, patient, patient2, stranger] = await ethers.getSigners();
    const c = await ethers.deployContract('MedicalRecordRegistry');
    await c.setDoctor(doctor.address, true);
    await c.setDoctor(doctor2.address, true);
    return { c, admin, doctor, doctor2, patient, patient2, stranger };
  }
  async function granted() {
    const f = await deploy();
    await f.c.connect(f.patient).grantAccess(f.doctor.address, 0);
    return f;
  }
  const err = (c, tx, name) => expect(tx).to.be.revertedWithCustomError(c, name);

  describe('setDoctor', () => {
    it('admin duyệt và khóa được, có phát sự kiện', async () => {
      const { c, stranger } = await loadFixture(deploy);
      await expect(c.setDoctor(stranger.address, true)).to.emit(c, 'DoctorStatusChanged').withArgs(stranger.address, true);
      expect(await c.isDoctor(stranger.address)).to.equal(true);
      await expect(c.setDoctor(stranger.address, false)).to.emit(c, 'DoctorStatusChanged').withArgs(stranger.address, false);
      expect(await c.isDoctor(stranger.address)).to.equal(false);
    });
    it('người khác không gọi được, không nhận địa chỉ 0', async () => {
      const { c, doctor, stranger } = await loadFixture(deploy);
      await err(c, c.connect(doctor).setDoctor(stranger.address, true), 'NotAdmin');
      await err(c, c.setDoctor(ethers.ZeroAddress, true), 'InvalidAddress');
    });
  });

  describe('Cấp và thu hồi quyền', () => {
    it('mặc định không có quyền; cấp không thời hạn thì luôn có', async () => {
      const { c, doctor, doctor2, patient } = await loadFixture(deploy);
      expect(await c.hasAccess(patient.address, doctor.address)).to.equal(false);
      await expect(c.connect(patient).grantAccess(doctor.address, 0))
        .to.emit(c, 'AccessGranted').withArgs(patient.address, doctor.address, 0);
      await time.increase(365 * 24 * HOUR);
      expect(await c.hasAccess(patient.address, doctor.address)).to.equal(true);
      expect(await c.hasAccess(patient.address, doctor2.address)).to.equal(false);
    });
    it('đúng thời điểm hết hạn thì mất quyền, cấp lại được', async () => {
      const { c, doctor, patient } = await loadFixture(deploy);
      const exp = (await time.latest()) + HOUR;
      await c.connect(patient).grantAccess(doctor.address, exp);
      await time.increaseTo(exp - 1);
      expect(await c.hasAccess(patient.address, doctor.address)).to.equal(true);
      await time.increaseTo(exp);
      expect(await c.hasAccess(patient.address, doctor.address)).to.equal(false);
      await c.connect(patient).grantAccess(doctor.address, 0);
      expect(await c.hasAccess(patient.address, doctor.address)).to.equal(true);
    });
    it('thu hồi xong mất quyền ngay, không thu hồi hai lần', async () => {
      const { c, doctor, patient } = await loadFixture(granted);
      await expect(c.connect(patient).revokeAccess(doctor.address))
        .to.emit(c, 'AccessRevoked').withArgs(patient.address, doctor.address);
      expect(await c.hasAccess(patient.address, doctor.address)).to.equal(false);
      await err(c, c.connect(patient).revokeAccess(doctor.address), 'GrantNotFound');
    });
    it('getGrant trả đúng thời hạn, thu hồi thì về rỗng', async () => {
      const { c, doctor, patient } = await loadFixture(deploy);
      const exp = (await time.latest()) + HOUR;
      await c.connect(patient).grantAccess(doctor.address, exp);
      expect(await c.getGrant(patient.address, doctor.address)).to.deep.equal([true, BigInt(exp)]);
      await c.connect(patient).revokeAccess(doctor.address);
      expect(await c.getGrant(patient.address, doctor.address)).to.deep.equal([false, 0n]);
    });
    it('người khác không thu hồi hộ được', async () => {
      const { c, doctor, patient, stranger } = await loadFixture(granted);
      await err(c, c.connect(stranger).revokeAccess(doctor.address), 'GrantNotFound');
      expect(await c.hasAccess(patient.address, doctor.address)).to.equal(true);
    });
    it('từ chối bác sĩ chưa duyệt, tự cấp cho mình, thời hạn đã qua', async () => {
      const { c, doctor, patient, stranger } = await loadFixture(deploy);
      await err(c, c.connect(patient).grantAccess(stranger.address, 0), 'NotDoctor');
      await err(c, c.connect(doctor).grantAccess(doctor.address, 0), 'InvalidAddress');
      await err(c, c.connect(patient).grantAccess(doctor.address, await time.latest()), 'InvalidExpiry');
    });
    it('khóa bác sĩ thì mất quyền ngay', async () => {
      const { c, doctor, patient } = await loadFixture(granted);
      await c.setDoctor(doctor.address, false);
      expect(await c.hasAccess(patient.address, doctor.address)).to.equal(false);
    });
  });

  describe('Hồ sơ', () => {
    it('ghi rồi đọc lại đúng, có phát sự kiện', async () => {
      const { c, doctor, patient } = await loadFixture(granted);
      await expect(c.connect(doctor).addRecord(1, patient.address, HASH, 0))
        .to.emit(c, 'RecordAdded').withArgs(1, patient.address, doctor.address, HASH, 0);
      const r = await c.getRecord(1);
      expect([r.patient, r.doctor, r.fileHash, r.previousId, r.createdAt])
        .to.deep.equal([patient.address, doctor.address, HASH, 0n, BigInt(await time.latest())]);
    });
    it('không ghi đè được, kể cả bác sĩ khác có quyền', async () => {
      const { c, doctor, doctor2, patient } = await loadFixture(granted);
      await c.connect(patient).grantAccess(doctor2.address, 0);
      await c.connect(doctor).addRecord(1, patient.address, HASH, 0);
      await err(c, c.connect(doctor).addRecord(1, patient.address, HASH2, 0), 'RecordExists');
      await err(c, c.connect(doctor2).addRecord(1, patient.address, HASH2, 0), 'RecordExists');
      expect((await c.getRecord(1)).fileHash).to.equal(HASH);
    });
    it('không có quyền, bị thu hồi hoặc hết hạn thì không ghi được', async () => {
      const { c, doctor, doctor2, patient } = await loadFixture(granted);
      await err(c, c.connect(doctor2).addRecord(1, patient.address, HASH, 0), 'NoAccess');
      await err(c, c.connect(patient).addRecord(1, patient.address, HASH, 0), 'NoAccess');
      await c.connect(patient).revokeAccess(doctor.address);
      await err(c, c.connect(doctor).addRecord(1, patient.address, HASH, 0), 'NoAccess');
      const exp = (await time.latest()) + HOUR;
      await c.connect(patient).grantAccess(doctor.address, exp);
      await time.increaseTo(exp);
      await err(c, c.connect(doctor).addRecord(1, patient.address, HASH, 0), 'NoAccess');
    });
    it('phiên bản mới giữ nguyên bản cũ, mỗi bản chỉ thay một lần', async () => {
      const { c, doctor, patient } = await loadFixture(granted);
      const d = c.connect(doctor);
      await d.addRecord(1, patient.address, HASH, 0);
      await d.addRecord(2, patient.address, HASH2, 1);
      expect((await c.getRecord(1)).fileHash).to.equal(HASH);
      expect((await c.getRecord(2)).previousId).to.equal(1);
      await err(c, d.addRecord(3, patient.address, HASH2, 1), 'InvalidPreviousRecord');
      await d.addRecord(3, patient.address, HASH, 2);
    });
    it('bản cũ không tồn tại hoặc của bệnh nhân khác thì từ chối', async () => {
      const { c, doctor, patient, patient2 } = await loadFixture(granted);
      await c.connect(patient2).grantAccess(doctor.address, 0);
      const d = c.connect(doctor);
      await d.addRecord(1, patient.address, HASH, 0);
      await err(c, d.addRecord(2, patient.address, HASH, 99), 'InvalidPreviousRecord');
      await err(c, d.addRecord(2, patient2.address, HASH, 1), 'InvalidPreviousRecord');
      await err(c, d.addRecord(2, patient.address, HASH, 2), 'InvalidPreviousRecord');
    });
    it('từ chối ID 0, mã băm rỗng; đọc hồ sơ không có thì báo lỗi', async () => {
      const { c, doctor, patient } = await loadFixture(granted);
      await err(c, c.connect(doctor).addRecord(0, patient.address, HASH, 0), 'InvalidRecordId');
      await err(c, c.connect(doctor).addRecord(1, patient.address, ethers.ZeroHash, 0), 'InvalidHash');
      await err(c, c.getRecord(1), 'RecordNotFound');
    });
  });

  describe('Truy cập khẩn cấp', () => {
    it('có quyền đúng 2 giờ rồi hết', async () => {
      const { c, doctor, patient } = await loadFixture(deploy);
      const tx = await c.connect(doctor).emergencyAccess(patient.address, HASH);
      const exp = (await time.latest()) + 2 * HOUR;
      await expect(tx).to.emit(c, 'EmergencyAccessed').withArgs(patient.address, doctor.address, HASH, exp);
      await time.increaseTo(exp - 1);
      expect(await c.hasEmergency(patient.address, doctor.address)).to.equal(true);
      await time.increaseTo(exp);
      expect(await c.hasEmergency(patient.address, doctor.address)).to.equal(false);
    });
    it('chỉ để xem: không thành quyền thường, không ghi hồ sơ được', async () => {
      const { c, doctor, patient } = await loadFixture(deploy);
      await c.connect(doctor).emergencyAccess(patient.address, HASH);
      expect(await c.hasAccess(patient.address, doctor.address)).to.equal(false);
      await err(c, c.connect(doctor).addRecord(1, patient.address, HASH, 0), 'NoAccess');
    });
    it('chỉ bác sĩ đã duyệt gọi được, bắt buộc có mã băm lý do', async () => {
      const { c, doctor, patient, stranger } = await loadFixture(deploy);
      await err(c, c.connect(stranger).emergencyAccess(patient.address, HASH), 'NotDoctor');
      await err(c, c.connect(doctor).emergencyAccess(patient.address, ethers.ZeroHash), 'InvalidHash');
      await err(c, c.connect(doctor).emergencyAccess(ethers.ZeroAddress, HASH), 'InvalidAddress');
      await err(c, c.connect(doctor).emergencyAccess(doctor.address, HASH), 'InvalidAddress');
    });
    it('khóa bác sĩ thì mất quyền khẩn cấp ngay', async () => {
      const { c, doctor, patient } = await loadFixture(deploy);
      await c.connect(doctor).emergencyAccess(patient.address, HASH);
      await c.setDoctor(doctor.address, false);
      expect(await c.hasEmergency(patient.address, doctor.address)).to.equal(false);
    });
  });
});
