const { getPool, sql } = require('../config/db')

const formatNotification = (row) => {
  if (!row) return null
  const relatedId = row.MaterialId || row.TestId || row.SubmissionId || null
  let relatedModel = null
  if (row.MaterialId) relatedModel = 'Material'
  else if (row.TestId) relatedModel = 'Test'
  else if (row.SubmissionId) relatedModel = 'TestSubmission'

  return {
    _id: row.NotificationId,
    id: row.NotificationId,
    NotificationId: row.NotificationId,
    sender: row.SenderId
      ? {
          _id: row.SenderId,
          id: row.SenderId,
          name: row.SenderName,
          email: row.SenderEmail,
          avatar: row.SenderAvatar,
          role: row.SenderRole,
        }
      : row.SenderId,
    receiver: row.ReceiverId,
    receiverRole: row.ReceiverRole,
    department: row.Department,
    type: row.Type,
    title: row.Title,
    message: row.Message,
    materialId: row.MaterialId,
    testId: row.TestId,
    submissionId: row.SubmissionId,
    relatedId: relatedId,
    relatedModel: relatedModel,
    isRead: Boolean(row.IsRead),
    createdAt: row.CreatedAt,
    updatedAt: row.UpdatedAt,
  }
}

exports.createNotification = async ({
  senderId,
  receiverId,
  receiverRole,
  department,
  type,
  title,
  message,
  materialId = null,
  testId = null,
  submissionId = null,
}) => {
  const pool = await getPool()
  const result = await pool.request()
    .input('SenderId', sql.NVarChar(50), String(senderId))
    .input('ReceiverId', sql.NVarChar(50), String(receiverId))
    .input('ReceiverRole', sql.VarChar(10), receiverRole)
    .input('Department', sql.NVarChar(100), department)
    .input('Type', sql.VarChar(30), type)
    .input('Title', sql.NVarChar(255), title)
    .input('Message', sql.NVarChar(sql.MAX), message)
    .input('MaterialId', sql.Int, materialId || null)
    .input('TestId', sql.Int, testId || null)
    .input('SubmissionId', sql.Int, submissionId || null)
    .query(`
      INSERT INTO Notifications (SenderId, ReceiverId, ReceiverRole, Department, Type, Title, Message, MaterialId, TestId, SubmissionId)
      OUTPUT INSERTED.*
      VALUES (@SenderId, @ReceiverId, @ReceiverRole, @Department, @Type, @Title, @Message, @MaterialId, @TestId, @SubmissionId)
    `)
  return formatNotification(result.recordset[0])
}

exports.createBatchNotifications = async (notifications = []) => {
  if (!notifications.length) return []
  const pool = await getPool()
  const transaction = new sql.Transaction(pool)
  await transaction.begin()

  try {
    const created = []
    // Chunk size 180 rows * 10 params = 1800 params (< 2100 SQL Server limit)
    const CHUNK_SIZE = 180

    for (let start = 0; start < notifications.length; start += CHUNK_SIZE) {
      const slice = notifications.slice(start, start + CHUNK_SIZE)
      const request = new sql.Request(transaction)
      const valueTuples = []

      for (let i = 0; i < slice.length; i++) {
        const n = slice[i]
        request.input(`s${i}`, sql.NVarChar(50), String(n.senderId))
        request.input(`r${i}`, sql.NVarChar(50), String(n.receiverId))
        request.input(`rr${i}`, sql.VarChar(10), n.receiverRole)
        request.input(`d${i}`, sql.NVarChar(100), n.department)
        request.input(`ty${i}`, sql.VarChar(30), n.type)
        request.input(`ti${i}`, sql.NVarChar(255), n.title)
        request.input(`m${i}`, sql.NVarChar(sql.MAX), n.message)
        request.input(`mid${i}`, sql.Int, n.materialId || null)
        request.input(`tid${i}`, sql.Int, n.testId || null)
        request.input(`sid${i}`, sql.Int, n.submissionId || null)
        valueTuples.push(`(@s${i}, @r${i}, @rr${i}, @d${i}, @ty${i}, @ti${i}, @m${i}, @mid${i}, @tid${i}, @sid${i})`)
      }

      const result = await request.query(`
        INSERT INTO Notifications (SenderId, ReceiverId, ReceiverRole, Department, Type, Title, Message, MaterialId, TestId, SubmissionId)
        OUTPUT INSERTED.*
        VALUES ${valueTuples.join(', ')}
      `)
      created.push(...result.recordset)
    }

    await transaction.commit()
    return created.map(formatNotification)
  } catch (err) {
    await transaction.rollback()
    throw err
  }
}

exports.getNotificationsByUser = async (userId) => {
  const pool = await getPool()
  const result = await pool.request()
    .input('UserId', sql.NVarChar(50), String(userId))
    .query(`
      SELECT 
        n.*,
        COALESCE(st.Name, std.Name, a.Name, 'System') AS SenderName,
        COALESCE(st.Email, std.Email, a.Email, '') AS SenderEmail,
        COALESCE(st.Avatar, std.Avatar, a.Avatar, '') AS SenderAvatar,
        CASE 
          WHEN st.StaffId IS NOT NULL THEN 'staff'
          WHEN std.StudentId IS NOT NULL THEN 'student'
          WHEN a.AdminId IS NOT NULL THEN 'admin'
          ELSE 'system'
        END AS SenderRole
      FROM Notifications n
      LEFT JOIN Staff st ON n.SenderId = CAST(st.StaffId AS NVARCHAR(50))
      LEFT JOIN Students std ON n.SenderId = std.StudentId
      LEFT JOIN Admins a ON n.SenderId = CAST(a.AdminId AS NVARCHAR(50))
      WHERE n.ReceiverId = @UserId
      ORDER BY n.CreatedAt DESC
    `)
  return result.recordset.map(formatNotification)
}

exports.markAsRead = async (notificationId, userId) => {
  const pool = await getPool()
  const result = await pool.request()
    .input('NotificationId', sql.Int, notificationId)
    .input('UserId', sql.NVarChar(50), String(userId))
    .query(`
      UPDATE Notifications
      SET IsRead = 1, UpdatedAt = SYSUTCDATETIME()
      OUTPUT INSERTED.*
      WHERE NotificationId = @NotificationId AND ReceiverId = @UserId
    `)
  return formatNotification(result.recordset[0])
}

exports.deleteNotification = async (notificationId, userId) => {
  const pool = await getPool()
  const result = await pool.request()
    .input('NotificationId', sql.Int, notificationId)
    .input('UserId', sql.NVarChar(50), String(userId))
    .query(`DELETE FROM Notifications WHERE NotificationId = @NotificationId AND ReceiverId = @UserId`)
  return result.rowsAffected[0] > 0
}
