const { getPool, sql } = require('../config/db')

const formatResult = (row) => {
  if (!row) return null
  const studentId = row.StudentId || (row.student ? row.student.id || row.student._id : null)
  return {
    _id: row.ResultId,
    id: row.ResultId,
    ResultId: row.ResultId,
    student: studentId
      ? {
          _id: studentId,
          id: studentId,
          studentId: studentId,
          name: row.StudentName,
          email: row.StudentEmail,
          regnum: row.StudentRegnum || '',
          studentUniqueId: studentId,
          uniqueId: studentId,
          studentCode: studentId,
          department: row.StudentDept || '',
          batch: row.StudentBatch || '',
        }
      : row.StudentId,
    test: row.TestId
      ? {
          _id: row.TestId,
          id: row.TestId,
          title: row.TestTitle,
          subject: row.TestSubject,
          department: row.TestDept,
        }
      : row.TestId,
    score: row.Score,
    totalMarks: row.TotalMarks,
    percentage: row.Percentage,
    createdAt: row.CreatedAt,
    updatedAt: row.UpdatedAt,
  }
}

const formatSubmission = (row) => {
  if (!row) return null
  return {
    _id: row.SubmissionId,
    id: row.SubmissionId,
    SubmissionId: row.SubmissionId,
    student: row.StudentId,
    test: row.TestId,
    score: row.Score,
    totalQuestions: row.TotalQuestions,
    smsStatus: row.SmsStatus,
    smsSentAt: row.SmsSentAt,
    createdAt: row.CreatedAt,
    updatedAt: row.UpdatedAt,
  }
}

exports.findExistingResult = async (studentId, testId) => {
  const pool = await getPool()
  const result = await pool.request()
    .input('StudentId', sql.NVarChar(50), String(studentId))
    .input('TestId', sql.Int, testId)
    .query(`SELECT * FROM Results WHERE StudentId = @StudentId AND TestId = @TestId`)
  return formatResult(result.recordset[0])
}

exports.createSubmissionAndResult = async ({
  studentId,
  testId,
  score,
  totalMarks,
  percentage,
  totalQuestions,
  smsStatus = 'not_sent',
  smsSentAt = null,
  studentAnswerMappings = [], // [{ questionId, selectedOptionId }]
}) => {
  const pool = await getPool()
  const transaction = new sql.Transaction(pool)
  await transaction.begin()

  try {
    // 1. Insert Result
    const resReq = new sql.Request(transaction)
    const resResult = await resReq
      .input('StudentId', sql.NVarChar(50), String(studentId))
      .input('TestId', sql.Int, testId)
      .input('Score', sql.Decimal(5, 2), score)
      .input('TotalMarks', sql.Decimal(5, 2), totalMarks)
      .input('Percentage', sql.Decimal(5, 2), percentage)
      .query(`
        INSERT INTO Results (StudentId, TestId, Score, TotalMarks, Percentage)
        OUTPUT INSERTED.*
        VALUES (@StudentId, @TestId, @Score, @TotalMarks, @Percentage)
      `)
    const createdResult = resResult.recordset[0]

    // 2. Insert TestSubmission
    const subReq = new sql.Request(transaction)
    const subResult = await subReq
      .input('StudentId', sql.NVarChar(50), String(studentId))
      .input('TestId', sql.Int, testId)
      .input('Score', sql.Int, Math.round(score))
      .input('TotalQuestions', sql.Int, totalQuestions)
      .input('SmsStatus', sql.VarChar(20), smsStatus)
      .input('SmsSentAt', sql.DateTime2, smsSentAt)
      .query(`
        INSERT INTO TestSubmissions (StudentId, TestId, Score, TotalQuestions, SmsStatus, SmsSentAt)
        OUTPUT INSERTED.*
        VALUES (@StudentId, @TestId, @Score, @TotalQuestions, @SmsStatus, @SmsSentAt)
      `)
    const createdSubmission = subResult.recordset[0]

    // 3. Batch-insert StudentAnswers in chunks (2 params/row -> up to 800 rows per query)
    const validAnswers = studentAnswerMappings.filter((ans) => ans.questionId)
    const ANS_CHUNK = 800
    for (let start = 0; start < validAnswers.length; start += ANS_CHUNK) {
      const slice = validAnswers.slice(start, start + ANS_CHUNK)
      const ansReq = new sql.Request(transaction).input('ResultId', sql.Int, createdResult.ResultId)
      const valueTuples = []

      for (let i = 0; i < slice.length; i++) {
        ansReq.input(`qid${i}`, sql.Int, slice[i].questionId)
        ansReq.input(`oid${i}`, sql.Int, slice[i].selectedOptionId || null)
        valueTuples.push(`(@ResultId, @qid${i}, @oid${i})`)
      }

      await ansReq.query(`
        INSERT INTO StudentAnswers (ResultId, QuestionId, SelectedOptionId)
        VALUES ${valueTuples.join(', ')}
      `)
    }

    await transaction.commit()

    return {
      result: formatResult(createdResult),
      submission: formatSubmission(createdSubmission),
    }
  } catch (error) {
    await transaction.rollback()
    throw error
  }
}

exports.getResultsByStudent = async (studentId, { page, limit } = {}) => {
  const pool = await getPool()
  const request = pool.request().input('StudentId', sql.NVarChar(50), String(studentId))

  if (page !== undefined || limit !== undefined) {
    const pageNum = Math.max(1, Number(page) || 1)
    const limitNum = Math.max(1, Number(limit) || 50)
    const offset = (pageNum - 1) * limitNum

    request.input('Offset', sql.Int, offset)
    request.input('PageLimit', sql.Int, limitNum)

    const result = await request.query(`
      SELECT 
        r.*,
        t.Title AS TestTitle,
        t.Subject AS TestSubject,
        t.Department AS TestDept,
        COUNT(*) OVER() AS TotalRowsCount
      FROM Results r
      INNER JOIN Tests t ON r.TestId = t.TestId
      WHERE r.StudentId = @StudentId
      ORDER BY r.CreatedAt DESC
      OFFSET @Offset ROWS FETCH NEXT @PageLimit ROWS ONLY
    `)

    const totalCount = result.recordset.length > 0 ? result.recordset[0].TotalRowsCount : 0
    return {
      results: result.recordset.map(formatResult),
      totalCount,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(totalCount / limitNum),
    }
  }

  const result = await request.query(`
    SELECT 
      r.*,
      t.Title AS TestTitle,
      t.Subject AS TestSubject,
      t.Department AS TestDept
    FROM Results r
    INNER JOIN Tests t ON r.TestId = t.TestId
    WHERE r.StudentId = @StudentId
    ORDER BY r.CreatedAt DESC
  `)
  return result.recordset.map(formatResult)
}

exports.getResultsByTest = async (testId, { page, limit } = {}) => {
  const pool = await getPool()
  const request = pool.request().input('TestId', sql.Int, Number(testId))

  if (page !== undefined || limit !== undefined) {
    const pageNum = Math.max(1, Number(page) || 1)
    const limitNum = Math.max(1, Number(limit) || 50)
    const offset = (pageNum - 1) * limitNum

    request.input('Offset', sql.Int, offset)
    request.input('PageLimit', sql.Int, limitNum)

    const result = await request.query(`
      SELECT 
        r.*,
        s.Name AS StudentName,
        s.Email AS StudentEmail,
        s.Regnum AS StudentRegnum,
        s.StudentId AS StudentId,
        COALESCE(d.DepartmentName, '') AS StudentDept,
        s.Batch AS StudentBatch,
        t.Title AS TestTitle,
        t.Subject AS TestSubject,
        t.Department AS TestDept,
        COUNT(*) OVER() AS TotalRowsCount
      FROM Results r
      INNER JOIN Students s ON r.StudentId = s.StudentId
      LEFT JOIN Departments d ON s.DepartmentId = d.DepartmentId
      INNER JOIN Tests t ON r.TestId = t.TestId
      WHERE r.TestId = @TestId
      ORDER BY r.Score DESC
      OFFSET @Offset ROWS FETCH NEXT @PageLimit ROWS ONLY
    `)

    const totalCount = result.recordset.length > 0 ? result.recordset[0].TotalRowsCount : 0
    return {
      results: result.recordset.map(formatResult),
      totalCount,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(totalCount / limitNum),
    }
  }

  const result = await request.query(`
    SELECT 
      r.*,
      s.Name AS StudentName,
      s.Email AS StudentEmail,
      s.Regnum AS StudentRegnum,
      s.StudentId AS StudentId,
      COALESCE(d.DepartmentName, '') AS StudentDept,
      s.Batch AS StudentBatch,
      t.Title AS TestTitle,
      t.Subject AS TestSubject,
      t.Department AS TestDept
    FROM Results r
    INNER JOIN Students s ON r.StudentId = s.StudentId
    LEFT JOIN Departments d ON s.DepartmentId = d.DepartmentId
    INNER JOIN Tests t ON r.TestId = t.TestId
    WHERE r.TestId = @TestId
    ORDER BY r.Score DESC
  `)
  return result.recordset.map(formatResult)
}

exports.getAllResults = async ({ department, search, testId, studentId, page, limit } = {}) => {
  const pool = await getPool()
  const request = pool.request()
  const conditions = []

  if (department) {
    request.input('Department', sql.NVarChar(100), department.trim())
    conditions.push('(d.DepartmentName = @Department OR t.Department = @Department)')
  }
  if (testId) {
    request.input('TestId', sql.Int, Number(testId))
    conditions.push('r.TestId = @TestId')
  }
  if (studentId) {
    request.input('StudentId', sql.NVarChar(50), String(studentId).trim())
    conditions.push('r.StudentId = @StudentId')
  }
  if (search) {
    request.input('Search', sql.NVarChar(100), `%${search.trim()}%`)
    conditions.push('(s.Name LIKE @Search OR s.Regnum LIKE @Search OR s.StudentId LIKE @Search OR t.Title LIKE @Search)')
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''

  if (page !== undefined || limit !== undefined) {
    const pageNum = Math.max(1, Number(page) || 1)
    const limitNum = Math.max(1, Number(limit) || 50)
    const offset = (pageNum - 1) * limitNum

    request.input('Offset', sql.Int, offset)
    request.input('PageLimit', sql.Int, limitNum)

    const result = await request.query(`
      SELECT 
        r.*,
        s.Name AS StudentName,
        s.Email AS StudentEmail,
        s.Regnum AS StudentRegnum,
        s.StudentId AS StudentId,
        COALESCE(d.DepartmentName, '') AS StudentDept,
        s.Batch AS StudentBatch,
        t.Title AS TestTitle,
        t.Subject AS TestSubject,
        t.Department AS TestDept,
        COUNT(*) OVER() AS TotalRowsCount
      FROM Results r
      INNER JOIN Students s ON r.StudentId = s.StudentId
      LEFT JOIN Departments d ON s.DepartmentId = d.DepartmentId
      INNER JOIN Tests t ON r.TestId = t.TestId
      ${whereClause}
      ORDER BY r.CreatedAt DESC
      OFFSET @Offset ROWS FETCH NEXT @PageLimit ROWS ONLY
    `)

    const totalCount = result.recordset.length > 0 ? result.recordset[0].TotalRowsCount : 0
    return {
      results: result.recordset.map(formatResult),
      totalCount,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(totalCount / limitNum),
    }
  }

  const result = await request.query(`
    SELECT 
      r.*,
      s.Name AS StudentName,
      s.Email AS StudentEmail,
      s.Regnum AS StudentRegnum,
      s.StudentId AS StudentId,
      COALESCE(d.DepartmentName, '') AS StudentDept,
      s.Batch AS StudentBatch,
      t.Title AS TestTitle,
      t.Subject AS TestSubject,
      t.Department AS TestDept
    FROM Results r
    INNER JOIN Students s ON r.StudentId = s.StudentId
    LEFT JOIN Departments d ON s.DepartmentId = d.DepartmentId
    INNER JOIN Tests t ON r.TestId = t.TestId
    ${whereClause}
    ORDER BY r.CreatedAt DESC
  `)
  return result.recordset.map(formatResult)
}

exports.deleteResult = async (resultId) => {
  const pool = await getPool()
  const result = await pool.request()
    .input('ResultId', sql.Int, resultId)
    .query(`DELETE FROM Results WHERE ResultId = @ResultId`)
  return result.rowsAffected[0] > 0
}
