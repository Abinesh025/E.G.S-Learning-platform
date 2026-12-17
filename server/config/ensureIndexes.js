const { getPool } = require('../config/db')

const INDEX_DEFINITIONS = [
  {
    name: 'IX_TestQuestions_TestId_Order',
    table: 'TestQuestions',
    ddl: 'CREATE NONCLUSTERED INDEX IX_TestQuestions_TestId_Order ON TestQuestions (TestId, QuestionOrder)',
  },
  {
    name: 'IX_QuestionOptions_QuestionId_Order',
    table: 'QuestionOptions',
    ddl: 'CREATE NONCLUSTERED INDEX IX_QuestionOptions_QuestionId_Order ON QuestionOptions (QuestionId, OptionOrder)',
  },
  {
    name: 'IX_Materials_Department_CreatedAt',
    table: 'Materials',
    ddl: 'CREATE NONCLUSTERED INDEX IX_Materials_Department_CreatedAt ON Materials (Department, CreatedAt DESC)',
  },
  {
    name: 'IX_Materials_CreatedAt',
    table: 'Materials',
    ddl: 'CREATE NONCLUSTERED INDEX IX_Materials_CreatedAt ON Materials (CreatedAt DESC)',
  },
  {
    name: 'IX_Tests_Department_CreatedAt',
    table: 'Tests',
    ddl: 'CREATE NONCLUSTERED INDEX IX_Tests_Department_CreatedAt ON Tests (Department, CreatedAt DESC)',
  },
  {
    name: 'IX_Tests_CreatedAt',
    table: 'Tests',
    ddl: 'CREATE NONCLUSTERED INDEX IX_Tests_CreatedAt ON Tests (CreatedAt DESC)',
  },
  {
    name: 'IX_Results_TestId_Score',
    table: 'Results',
    ddl: 'CREATE NONCLUSTERED INDEX IX_Results_TestId_Score ON Results (TestId, Score DESC)',
  },
  {
    name: 'IX_Results_CreatedAt',
    table: 'Results',
    ddl: 'CREATE NONCLUSTERED INDEX IX_Results_CreatedAt ON Results (CreatedAt DESC)',
  },
  {
    name: 'IX_Notifications_ReceiverId_CreatedAt',
    table: 'Notifications',
    ddl: 'CREATE NONCLUSTERED INDEX IX_Notifications_ReceiverId_CreatedAt ON Notifications (ReceiverId, CreatedAt DESC)',
  },
  {
    name: 'IX_Messages_Room_CreatedAt',
    table: 'Messages',
    ddl: 'CREATE NONCLUSTERED INDEX IX_Messages_Room_CreatedAt ON Messages (Room, CreatedAt)',
  },
  {
    name: 'IX_Messages_Sender_Receiver_CreatedAt',
    table: 'Messages',
    ddl: 'CREATE NONCLUSTERED INDEX IX_Messages_Sender_Receiver_CreatedAt ON Messages (SenderId, ReceiverId, CreatedAt)',
  },
  {
    name: 'IX_Students_DepartmentId_CreatedAt',
    table: 'Students',
    ddl: 'CREATE NONCLUSTERED INDEX IX_Students_DepartmentId_CreatedAt ON Students (DepartmentId, CreatedAt DESC)',
  },
  {
    name: 'IX_Staff_DepartmentId_CreatedAt',
    table: 'Staff',
    ddl: 'CREATE NONCLUSTERED INDEX IX_Staff_DepartmentId_CreatedAt ON Staff (DepartmentId, CreatedAt DESC)',
  },
]

/**
 * Ensures nonclustered performance indexes exist in SQL Server.
 * Idempotent and safe to run at server startup without altering table schemas.
 */
async function ensureDatabaseIndexes() {
  const pool = await getPool()

  const batchSql = INDEX_DEFINITIONS.map(
    (idx) => `
      IF OBJECT_ID('${idx.table}', 'U') IS NOT NULL
         AND NOT EXISTS (
           SELECT 1 FROM sys.indexes
           WHERE name = '${idx.name}' AND object_id = OBJECT_ID('${idx.table}')
         )
      BEGIN
        ${idx.ddl};
      END
    `
  ).join('\n')

  await pool.request().query(batchSql)
}

module.exports = { ensureDatabaseIndexes }
