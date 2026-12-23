const { getPool, sql } = require('../config/db')

const formatTest = (row, questions = []) => {
  if (!row) return null
  return {
    _id: row.TestId,
    id: row.TestId,
    TestId: row.TestId,
    title: row.Title,
    subject: row.Subject,
    department: row.Department,
    duration: row.Duration,
    createdBy: row.CreatedBy,
    creatorName: row.CreatorName,
    createdAt: row.CreatedAt,
    updatedAt: row.UpdatedAt,
    questions: questions,
  }
}

/**
 * Create Test with batched multi-row inserts for TestQuestions and QuestionOptions
 * (reduces 250+ sequential SQL round-trips down to ~3 queries).
 */
exports.createTestWithQuestions = async ({
  title,
  subject,
  department,
  duration,
  createdBy,
  questions,
}) => {
  const pool = await getPool()
  const transaction = new sql.Transaction(pool)
  await transaction.begin()

  try {
    // 1. Insert Test header
    const testResult = await new sql.Request(transaction)
      .input('Title', sql.NVarChar(200), title)
      .input('Subject', sql.NVarChar(100), subject)
      .input('Department', sql.NVarChar(100), department || '')
      .input('Duration', sql.Int, duration)
      .input('CreatedBy', sql.Int, createdBy)
      .query(`
        INSERT INTO Tests (Title, Subject, Department, Duration, CreatedBy)
        OUTPUT INSERTED.*
        VALUES (@Title, @Subject, @Department, @Duration, @CreatedBy)
      `)

    const createdTest = testResult.recordset[0]
    const testId = createdTest.TestId
    if (!questions || questions.length === 0) {
      await transaction.commit()
      return formatTest(createdTest, [])
    }

    // 2. Batch-insert TestQuestions in chunks of 500 (3 params/row = 1500 < 2100 SQL Server limit)
    const insertedQuestionRows = []
    const Q_CHUNK = 500
    for (let start = 0; start < questions.length; start += Q_CHUNK) {
      const slice = questions.slice(start, start + Q_CHUNK)
      const qReq = new sql.Request(transaction).input('TestId', sql.Int, testId)
      const valueTuples = []

      for (let i = 0; i < slice.length; i++) {
        const idx = start + i
        qReq.input(`qt${i}`, sql.NVarChar(sql.MAX), slice[i].question)
        qReq.input(`qo${i}`, sql.Int, idx + 1)
        valueTuples.push(`(@TestId, @qt${i}, @qo${i})`)
      }

      const qResult = await qReq.query(`
        INSERT INTO TestQuestions (TestId, QuestionText, QuestionOrder)
        OUTPUT INSERTED.*
        VALUES ${valueTuples.join(', ')}
      `)
      insertedQuestionRows.push(...qResult.recordset)
    }

    // Map QuestionOrder -> QuestionId in O(Q)
    const questionByOrder = new Map()
    for (const row of insertedQuestionRows) {
      questionByOrder.set(Number(row.QuestionOrder), row)
    }

    // 3. Collect and batch-insert QuestionOptions in chunks of 400 (4 params/row = 1600 < 2100)
    const pendingOptions = []
    for (let qIdx = 0; qIdx < questions.length; qIdx++) {
      const q = questions[qIdx]
      const qRow = questionByOrder.get(qIdx + 1)
      if (!qRow) continue
      const questionId = qRow.QuestionId

      for (let oIdx = 0; oIdx < q.options.length; oIdx++) {
        pendingOptions.push({
          qOrder: qIdx + 1,
          questionId,
          optionText: q.options[oIdx],
          optionOrder: oIdx + 1,
          isCorrect: oIdx === Number(q.correctAnswer) ? 1 : 0,
        })
      }
    }

    const insertedOptionRows = []
    const OPT_CHUNK = 400
    for (let start = 0; start < pendingOptions.length; start += OPT_CHUNK) {
      const slice = pendingOptions.slice(start, start + OPT_CHUNK)
      const optReq = new sql.Request(transaction)
      const valueTuples = []

      for (let i = 0; i < slice.length; i++) {
        const item = slice[i]
        optReq.input(`qid${i}`, sql.Int, item.questionId)
        optReq.input(`txt${i}`, sql.NVarChar(1000), item.optionText)
        optReq.input(`ord${i}`, sql.Int, item.optionOrder)
        optReq.input(`cor${i}`, sql.Bit, item.isCorrect)
        valueTuples.push(`(@qid${i}, @txt${i}, @ord${i}, @cor${i})`)
      }

      const optResult = await optReq.query(`
        INSERT INTO QuestionOptions (QuestionId, OptionText, OptionOrder, IsCorrect)
        OUTPUT INSERTED.*
        VALUES ${valueTuples.join(', ')}
      `)
      insertedOptionRows.push(...optResult.recordset)
    }

    // Group inserted options by QuestionId in O(O) using Map
    const optionsByQuestionId = new Map()
    for (const optRow of insertedOptionRows) {
      let bucket = optionsByQuestionId.get(optRow.QuestionId)
      if (!bucket) {
        bucket = []
        optionsByQuestionId.set(optRow.QuestionId, bucket)
      }
      bucket.push(optRow)
    }

    const formattedQuestions = questions.map((q, qIdx) => {
      const qRow = questionByOrder.get(qIdx + 1)
      const qId = qRow.QuestionId
      const opts = (optionsByQuestionId.get(qId) || []).sort((a, b) => a.OptionOrder - b.OptionOrder)
      return {
        _id: qId,
        id: qId,
        question: qRow.QuestionText,
        options: opts.map((o) => o.OptionText),
        optionsData: opts,
        correctAnswer: q.correctAnswer,
      }
    })

    await transaction.commit()
    return formatTest(createdTest, formattedQuestions)
  } catch (error) {
    await transaction.rollback()
    throw error
  }
}

// Get all tests using single grouped QuestionCount JOIN instead of correlated subquery
exports.getTests = async ({ department, createdBy, search, page, limit } = {}) => {
  const pool = await getPool()
  const request = pool.request()
  const conditions = []

  if (department) {
    request.input('Department', sql.NVarChar(100), department)
    conditions.push('t.Department = @Department')
  }
  if (createdBy) {
    request.input('CreatedBy', sql.Int, createdBy)
    conditions.push('t.CreatedBy = @CreatedBy')
  }
  if (search) {
    request.input('Search', sql.NVarChar(100), `%${search.trim()}%`)
    conditions.push('(t.Title LIKE @Search OR t.Subject LIKE @Search OR t.Department LIKE @Search)')
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''

  const formatTestRow = (row) => ({
    _id: row.TestId,
    id: row.TestId,
    TestId: row.TestId,
    title: row.Title,
    subject: row.Subject,
    department: row.Department,
    duration: row.Duration,
    createdBy: row.CreatedBy,
    creatorName: row.CreatorName,
    questionCount: row.QuestionCount || 0,
    createdAt: row.CreatedAt,
    updatedAt: row.UpdatedAt,
  })

  if (page !== undefined || limit !== undefined) {
    const pageNum = Math.max(1, Number(page) || 1)
    const limitNum = Math.max(1, Number(limit) || 50)
    request.input('Offset', sql.Int, (pageNum - 1) * limitNum)
    request.input('PageLimit', sql.Int, limitNum)

    const query = `
      SELECT 
        t.*,
        u.Name AS CreatorName,
        ISNULL(qc.QuestionCount, 0) AS QuestionCount,
        COUNT(*) OVER() AS TotalRowsCount
      FROM Tests t
      LEFT JOIN Staff u ON t.CreatedBy = u.StaffId
      LEFT JOIN (
        SELECT TestId, COUNT(*) AS QuestionCount
        FROM TestQuestions
        GROUP BY TestId
      ) qc ON qc.TestId = t.TestId
      ${whereClause}
      ORDER BY t.CreatedAt DESC
      OFFSET @Offset ROWS FETCH NEXT @PageLimit ROWS ONLY
    `
    const result = await request.query(query)
    const totalCount = result.recordset.length > 0 ? result.recordset[0].TotalRowsCount : 0
    return {
      tests: result.recordset.map(formatTestRow),
      totalCount,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(totalCount / limitNum),
    }
  }

  const query = `
    SELECT 
      t.*,
      u.Name AS CreatorName,
      ISNULL(qc.QuestionCount, 0) AS QuestionCount
    FROM Tests t
    LEFT JOIN Staff u ON t.CreatedBy = u.StaffId
    LEFT JOIN (
      SELECT TestId, COUNT(*) AS QuestionCount
      FROM TestQuestions
      GROUP BY TestId
    ) qc ON qc.TestId = t.TestId
    ${whereClause}
    ORDER BY t.CreatedAt DESC
  `
  const result = await request.query(query)
  return result.recordset.map(formatTestRow)
}

/**
 * Fetches test header, questions, and options in parallel (Promise.all)
 * and groups options via O(Q + O) Map indexing instead of O(Q * O) .filter().
 */
exports.getTestById = async (testId, includeCorrectAnswer = false) => {
  const pool = await getPool()
  const numericTestId = Number(testId)

  const [testResult, questionsResult, optionsResult] = await Promise.all([
    pool.request()
      .input('TestId', sql.Int, numericTestId)
      .query(`
        SELECT t.*, u.Name AS CreatorName
        FROM Tests t
        LEFT JOIN Staff u ON t.CreatedBy = u.StaffId
        WHERE t.TestId = @TestId
      `),
    pool.request()
      .input('TestId', sql.Int, numericTestId)
      .query(`
        SELECT * FROM TestQuestions
        WHERE TestId = @TestId
        ORDER BY QuestionOrder ASC
      `),
    pool.request()
      .input('TestId', sql.Int, numericTestId)
      .query(`
        SELECT qo.* 
        FROM QuestionOptions qo
        INNER JOIN TestQuestions tq ON qo.QuestionId = tq.QuestionId
        WHERE tq.TestId = @TestId
        ORDER BY qo.QuestionId ASC, qo.OptionOrder ASC
      `),
  ])

  if (testResult.recordset.length === 0) return null
  const testRow = testResult.recordset[0]

  // Single-pass O(O) hash map grouping options by QuestionId
  const optionsByQuestionId = new Map()
  for (const opt of optionsResult.recordset) {
    let bucket = optionsByQuestionId.get(opt.QuestionId)
    if (!bucket) {
      bucket = []
      optionsByQuestionId.set(opt.QuestionId, bucket)
    }
    bucket.push(opt)
  }

  // Single-pass O(Q) question assembly
  const questions = questionsResult.recordset.map((q) => {
    const qOptions = optionsByQuestionId.get(q.QuestionId) || []
    const optionsText = new Array(qOptions.length)
    const rawOptions = new Array(qOptions.length)
    let correctIdx = -1

    for (let i = 0; i < qOptions.length; i++) {
      const o = qOptions[i]
      optionsText[i] = o.OptionText
      rawOptions[i] = {
        optionId: o.OptionId,
        optionText: o.OptionText,
        optionOrder: o.OptionOrder,
        isCorrect: o.IsCorrect,
      }
      if (correctIdx === -1 && (o.IsCorrect === true || o.IsCorrect === 1)) {
        correctIdx = i
      }
    }

    const qObj = {
      _id: q.QuestionId,
      id: q.QuestionId,
      QuestionId: q.QuestionId,
      question: q.QuestionText,
      options: optionsText,
      rawOptions,
    }

    if (includeCorrectAnswer) {
      qObj.correctAnswer = correctIdx >= 0 ? correctIdx : 0
    }
    return qObj
  })

  return formatTest(testRow, questions)
}

exports.deleteTest = async (testId) => {
  const pool = await getPool()
  const numericTestId = Number(testId)
  const transaction = new sql.Transaction(pool)
  await transaction.begin()

  try {
    // 1. Delete StudentAnswers referencing this test's results, questions, or options
    await new sql.Request(transaction)
      .input('TestId', sql.Int, numericTestId)
      .query(`
        DELETE sa
        FROM StudentAnswers sa
        WHERE sa.ResultId IN (SELECT ResultId FROM Results WHERE TestId = @TestId)
           OR sa.QuestionId IN (SELECT QuestionId FROM TestQuestions WHERE TestId = @TestId)
           OR sa.SelectedOptionId IN (
             SELECT qo.OptionId
             FROM QuestionOptions qo
             INNER JOIN TestQuestions tq ON qo.QuestionId = tq.QuestionId
             WHERE tq.TestId = @TestId
           )
      `)

    // 2. Delete Notifications referencing this test or its submissions
    //    (CK_Notifications_ExclusiveArc forbids nulling TestId/SubmissionId)
    await new sql.Request(transaction)
      .input('TestId', sql.Int, numericTestId)
      .query(`
        DELETE FROM Notifications
        WHERE TestId = @TestId
           OR SubmissionId IN (SELECT SubmissionId FROM TestSubmissions WHERE TestId = @TestId)
      `)

    // 3. Delete Results and TestSubmissions
    await new sql.Request(transaction)
      .input('TestId', sql.Int, numericTestId)
      .query(`DELETE FROM Results WHERE TestId = @TestId`)

    await new sql.Request(transaction)
      .input('TestId', sql.Int, numericTestId)
      .query(`DELETE FROM TestSubmissions WHERE TestId = @TestId`)

    // 4. Delete Test (cascades to TestQuestions -> QuestionOptions)
    const result = await new sql.Request(transaction)
      .input('TestId', sql.Int, numericTestId)
      .query(`DELETE FROM Tests WHERE TestId = @TestId`)

    await transaction.commit()
    return result.rowsAffected[0] > 0
  } catch (error) {
    await transaction.rollback()
    throw error
  }
}
