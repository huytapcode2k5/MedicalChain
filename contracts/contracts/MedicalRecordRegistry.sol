// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title Sổ đăng ký hồ sơ y tế
/// @notice Chỉ lưu quyền truy cập và mã băm. Không ghi tên, nội dung hồ sơ hay lý do dạng chữ lên chuỗi.
contract MedicalRecordRegistry {
    struct Grant {
        bool active;
        uint64 expiresAt; // giây Unix, 0 = không hết hạn
    }

    struct Record {
        address patient;
        address doctor;
        bytes32 fileHash; // SHA-256 của file gốc
        uint256 previousId; // 0 = phiên bản đầu tiên
        uint64 createdAt;
    }

    uint64 public constant EMERGENCY_DURATION = 2 hours;

    address public immutable admin;
    mapping(address => bool) public isDoctor;

    mapping(address => mapping(address => Grant)) private _grants; // bệnh nhân => bác sĩ
    mapping(address => mapping(address => uint64)) private _emergencyUntil; // bệnh nhân => bác sĩ
    mapping(uint256 => Record) private _records;
    mapping(uint256 => bool) private _replaced; // hồ sơ đã có phiên bản mới hơn

    event DoctorStatusChanged(address indexed doctor, bool active);
    event AccessGranted(address indexed patient, address indexed doctor, uint64 expiresAt);
    event AccessRevoked(address indexed patient, address indexed doctor);
    event RecordAdded(
        uint256 indexed recordId,
        address indexed patient,
        address indexed doctor,
        bytes32 fileHash,
        uint256 previousId
    );
    event EmergencyAccessed(
        address indexed patient,
        address indexed doctor,
        bytes32 reasonHash,
        uint64 expiresAt
    );

    error NotAdmin();
    error NotDoctor();
    error NoAccess();
    error InvalidAddress();
    error InvalidExpiry();
    error InvalidHash();
    error InvalidRecordId();
    error GrantNotFound();
    error RecordExists();
    error RecordNotFound();
    error InvalidPreviousRecord();

    constructor() {
        admin = msg.sender;
    }

    // ---------- Admin ----------

    /// @notice Duyệt (true) hoặc khóa (false) bác sĩ. Bác sĩ bị khóa mất hiệu lực mọi quyền ngay.
    function setDoctor(address doctor, bool active) external {
        if (msg.sender != admin) revert NotAdmin();
        if (doctor == address(0)) revert InvalidAddress();
        isDoctor[doctor] = active;
        emit DoctorStatusChanged(doctor, active);
    }

    // ---------- Bệnh nhân ----------

    /// @notice Cấp quyền cho bác sĩ đã duyệt. Gọi lại thì thay thời hạn cũ.
    function grantAccess(address doctor, uint64 expiresAt) external {
        if (doctor == msg.sender) revert InvalidAddress();
        if (!isDoctor[doctor]) revert NotDoctor();
        if (expiresAt != 0 && expiresAt <= block.timestamp) revert InvalidExpiry();
        _grants[msg.sender][doctor] = Grant(true, expiresAt);
        emit AccessGranted(msg.sender, doctor, expiresAt);
    }

    /// @notice Thu hồi quyền đã cấp. Không ảnh hưởng quyền khẩn cấp đang còn hạn.
    function revokeAccess(address doctor) external {
        if (!_grants[msg.sender][doctor].active) revert GrantNotFound();
        delete _grants[msg.sender][doctor];
        emit AccessRevoked(msg.sender, doctor);
    }

    // ---------- Bác sĩ ----------

    /// @notice Ghi mã băm hồ sơ. Cần quyền do bệnh nhân cấp; quyền khẩn cấp chỉ để xem.
    /// @param recordId RecordId trong SQL Server
    /// @param previousId hồ sơ được thay thế, 0 nếu là bản đầu
    function addRecord(uint256 recordId, address patient, bytes32 fileHash, uint256 previousId) external {
        if (!hasAccess(patient, msg.sender)) revert NoAccess();
        if (recordId == 0) revert InvalidRecordId();
        if (fileHash == bytes32(0)) revert InvalidHash();
        if (_records[recordId].patient != address(0)) revert RecordExists();
        if (previousId != 0) {
            // Bản cũ phải cùng bệnh nhân và chưa từng bị thay thế
            if (_records[previousId].patient != patient || _replaced[previousId]) revert InvalidPreviousRecord();
            _replaced[previousId] = true;
        }
        _records[recordId] = Record(patient, msg.sender, fileHash, previousId, uint64(block.timestamp));
        emit RecordAdded(recordId, patient, msg.sender, fileHash, previousId);
    }

    /// @notice Mở quyền xem khẩn cấp trong 2 giờ. Gọi lại thì tính lại 2 giờ từ lúc gọi.
    /// @param reasonHash mã băm của lý do kèm salt, để không đoán ngược được lý do
    function emergencyAccess(address patient, bytes32 reasonHash) external {
        if (!isDoctor[msg.sender]) revert NotDoctor();
        if (patient == address(0) || patient == msg.sender) revert InvalidAddress();
        if (reasonHash == bytes32(0)) revert InvalidHash();
        uint64 expiresAt = uint64(block.timestamp) + EMERGENCY_DURATION;
        _emergencyUntil[patient][msg.sender] = expiresAt;
        emit EmergencyAccessed(patient, msg.sender, reasonHash, expiresAt);
    }

    // ---------- Đọc ----------

    /// @notice Quyền do bệnh nhân cấp còn hiệu lực không (không tính quyền khẩn cấp).
    function hasAccess(address patient, address doctor) public view returns (bool) {
        Grant storage g = _grants[patient][doctor];
        return isDoctor[doctor] && g.active && (g.expiresAt == 0 || g.expiresAt > block.timestamp);
    }

    /// @notice Chi tiết quyền đang lưu, để server đối chiếu và hiển thị thời hạn.
    function getGrant(address patient, address doctor) external view returns (bool active, uint64 expiresAt) {
        Grant storage g = _grants[patient][doctor];
        return (g.active, g.expiresAt);
    }

    function hasEmergency(address patient, address doctor) external view returns (bool) {
        return isDoctor[doctor] && _emergencyUntil[patient][doctor] > block.timestamp;
    }

    /// @notice Lấy mã băm để đối chiếu với file. Báo lỗi nếu hồ sơ chưa có trên chuỗi.
    function getRecord(uint256 recordId) external view returns (Record memory) {
        if (_records[recordId].patient == address(0)) revert RecordNotFound();
        return _records[recordId];
    }
}
