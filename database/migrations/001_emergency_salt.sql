-- Người A: chạy sau medical_records.sql. Chạy lại nhiều lần không sao.
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO
USE MedicalChain;
GO
-- Salt để đối chiếu Reason với reasonHash trên contract
IF COL_LENGTH('EmergencyAccess', 'ReasonSalt') IS NULL
    ALTER TABLE EmergencyAccess ADD ReasonSalt CHAR(66) NULL;
GO
-- Một giao dịch chỉ được ghi một lần
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_Emergency_Tx')
    CREATE UNIQUE INDEX UX_Emergency_Tx ON EmergencyAccess(TxHash) WHERE TxHash IS NOT NULL;
GO
