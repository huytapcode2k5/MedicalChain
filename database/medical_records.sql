SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;  -- bắt buộc cho filtered index
GO

IF DB_ID(N'MedicalChain') IS NULL
    CREATE DATABASE MedicalChain;
GO

USE MedicalChain;
GO

-- Tài khoản và hồ sơ cá nhân
CREATE TABLE Users (
    UserId        INT IDENTITY(1,1) PRIMARY KEY,
    FullName      NVARCHAR(100) NOT NULL,
    Email         NVARCHAR(150) NOT NULL UNIQUE,
    PasswordHash  VARCHAR(255)  NOT NULL,
    Role          VARCHAR(10)   NOT NULL CHECK (Role IN ('admin','doctor','patient')),
    Status        VARCHAR(10)   NOT NULL DEFAULT 'pending'  -- bác sĩ chờ duyệt
                  CHECK (Status IN ('pending','active','locked')),
    Phone         VARCHAR(20)   NULL,
    DateOfBirth   DATE          NULL,
    WalletAddress CHAR(42)      NULL,
    WalletNonce   VARCHAR(64)   NULL,  -- chuỗi để ký khi liên kết ví
    CreatedAt     DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
);
GO
CREATE UNIQUE INDEX UX_Users_Wallet ON Users(WalletAddress) WHERE WalletAddress IS NOT NULL;
GO

CREATE TABLE PasswordResets (
    ResetId   INT IDENTITY(1,1) PRIMARY KEY,
    UserId    INT       NOT NULL REFERENCES Users(UserId),
    TokenHash CHAR(64)  NOT NULL UNIQUE,
    ExpiresAt DATETIME2 NOT NULL,
    UsedAt    DATETIME2 NULL
);
GO

-- Hồ sơ: mỗi lần cập nhật là một dòng mới, giữ nguyên bản cũ
CREATE TABLE MedicalRecords (
    RecordId         INT IDENTITY(1,1) PRIMARY KEY,
    PatientId        INT            NOT NULL REFERENCES Users(UserId),
    DoctorId         INT            NOT NULL REFERENCES Users(UserId),
    RecordType       VARCHAR(15)    NOT NULL
                     CHECK (RecordType IN ('diagnosis','prescription','lab','other')),
    Title            NVARCHAR(200)  NOT NULL,
    VisitDate        DATE           NOT NULL,   -- dùng cho dòng thời gian
    VersionNo        INT            NOT NULL DEFAULT 1,
    PreviousRecordId INT            NULL REFERENCES MedicalRecords(RecordId),
    FilePath         NVARCHAR(400)  NOT NULL,
    FileName         NVARCHAR(200)  NOT NULL,
    FileHash         CHAR(64)       NOT NULL,   -- SHA-256, đối chiếu với on-chain
    EncryptedKey     VARBINARY(256) NOT NULL,   -- khóa file, mã hóa bằng khóa chủ
    KeyIv            VARBINARY(16)  NOT NULL,
    KeyAuthTag       VARBINARY(16)  NOT NULL,
    FileIv           VARBINARY(16)  NOT NULL,
    FileAuthTag      VARBINARY(16)  NOT NULL,
    TxHash           CHAR(66)       NULL,
    TxStatus         VARCHAR(10)    NOT NULL DEFAULT 'pending'
                     CHECK (TxStatus IN ('pending','confirmed','failed')),
    CreatedAt        DATETIME2      NOT NULL DEFAULT SYSUTCDATETIME()
);
GO
CREATE INDEX IX_Records_Patient ON MedicalRecords(PatientId, VisitDate DESC);
GO
-- Một phiên bản chỉ được thay thế một lần (bỏ qua giao dịch lỗi)
CREATE UNIQUE INDEX UX_Records_Previous ON MedicalRecords(PreviousRecordId)
    WHERE PreviousRecordId IS NOT NULL AND TxStatus <> 'failed';
GO

-- Bác sĩ gửi yêu cầu, bệnh nhân duyệt hoặc từ chối
CREATE TABLE AccessRequests (
    RequestId   INT IDENTITY(1,1) PRIMARY KEY,
    PatientId   INT           NOT NULL REFERENCES Users(UserId),
    DoctorId    INT           NOT NULL REFERENCES Users(UserId),
    Reason      NVARCHAR(500) NULL,
    Status      VARCHAR(10)   NOT NULL DEFAULT 'pending'
                CHECK (Status IN ('pending','approved','rejected')),
    CreatedAt   DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
    RespondedAt DATETIME2     NULL
);
GO
CREATE UNIQUE INDEX UX_Requests_Pending
    ON AccessRequests(PatientId, DoctorId) WHERE Status = 'pending';
GO

-- Quyền truy cập: bản sao để hiển thị, quyền thật kiểm tra trên contract
CREATE TABLE AccessGrants (
    GrantId      INT IDENTITY(1,1) PRIMARY KEY,
    PatientId    INT       NOT NULL REFERENCES Users(UserId),
    DoctorId     INT       NOT NULL REFERENCES Users(UserId),
    ExpiresAt    DATETIME2 NULL,
    GrantTxHash  CHAR(66)  NOT NULL,
    RevokeTxHash CHAR(66)  NULL,
    GrantedAt    DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    RevokedAt    DATETIME2 NULL,
    CHECK (PatientId <> DoctorId)
);
GO
CREATE UNIQUE INDEX UX_Grants_Active
    ON AccessGrants(PatientId, DoctorId) WHERE RevokedAt IS NULL;
GO

-- Truy cập khẩn cấp: bắt buộc có lý do, tự hết hạn
CREATE TABLE EmergencyAccess (
    EmergencyId INT IDENTITY(1,1) PRIMARY KEY,
    PatientId   INT           NOT NULL REFERENCES Users(UserId),
    DoctorId    INT           NOT NULL REFERENCES Users(UserId),
    Reason      NVARCHAR(500) NOT NULL CHECK (LEN(Reason) >= 10),
    TxHash      CHAR(66)      NULL,
    CreatedAt   DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
    ExpiresAt   DATETIME2     NOT NULL
);
GO

-- Nhật ký truy cập hồ sơ
CREATE TABLE AccessLogs (
    LogId       BIGINT IDENTITY(1,1) PRIMARY KEY,
    UserId      INT         NOT NULL REFERENCES Users(UserId),
    RecordId    INT         NOT NULL REFERENCES MedicalRecords(RecordId),
    Action      VARCHAR(10) NOT NULL CHECK (Action IN ('view','download','verify')),
    IsAllowed   BIT         NOT NULL,
    IsEmergency BIT         NOT NULL DEFAULT 0,
    CreatedAt   DATETIME2   NOT NULL DEFAULT SYSUTCDATETIME()
);
GO
CREATE INDEX IX_Logs_Record ON AccessLogs(RecordId, CreatedAt DESC);
GO

CREATE TABLE Notifications (
    NotificationId BIGINT IDENTITY(1,1) PRIMARY KEY,
    UserId         INT           NOT NULL REFERENCES Users(UserId),
    Type           VARCHAR(20)   NOT NULL
                   CHECK (Type IN ('request','grant','revoke','access','emergency')),
    Message        NVARCHAR(500) NOT NULL,
    IsRead         BIT           NOT NULL DEFAULT 0,
    CreatedAt      DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
);
GO
CREATE INDEX IX_Notifications_User ON Notifications(UserId, IsRead, CreatedAt DESC);
GO
