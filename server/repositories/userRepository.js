const { getPool, sql } = require('../config/db')
const departmentRepository = require('./departmentRepository')
const yearRepository = require('./yearRepository')
const { ROLES } = require('../common')
const TTLCache = require('../utils/cache')

// Short-TTL user cache keyed by `${role || 'any'}:${idStr}` for O(1) auth middleware lookups
const userByIdCache = new TTLCache({ defaultTtlMs: 30 * 1000, maxEntries: 1500 })

const invalidateUserCache = (userId = null) => {
  if (!userId) {
    userByIdCache.clear()
    return
  }
  const idStr = String(userId).trim()
  userByIdCache.delete(`any:${idStr}`)
  userByIdCache.delete(`${ROLES.STUDENT}:${idStr}`)
  userByIdCache.delete(`${ROLES.STAFF}:${idStr}`)
  userByIdCache.delete(`${ROLES.ADMIN}:${idStr}`)
}

// Helper to format user row with both lowercase and PascalCase properties for 100% frontend & backend compatibility
const formatUser = (row) => {
  if (!row) return null

  const id = row.Id || row.StudentId || (row.StaffId ? String(row.StaffId) : null) || (row.AdminId ? String(row.AdminId) : null)
  const studentId = row.StudentId || (row.Role === ROLES.STUDENT ? id : '')
  const regnum = row.StudentRegnum || row.StaffRegnum || row.Regnum || ''
  const departmentName = row.DepartmentName || row.Department || ''
  const departmentId = row.StudentDeptId || row.StaffDeptId || row.DepartmentId || null
  const batch = row.StudentBatch || row.Batch || ''
  const semester =
    row.StudentSemester !== undefined && row.StudentSemester !== null
      ? Number(row.StudentSemester)
      : row.Semester !== undefined && row.Semester !== null
      ? Number(row.Semester)
      : null

  const yearId = row.YearId || null
  const yearName = row.YearName || ''
  const yearCode = row.YearCode || ''
  const yearNumber = row.YearNumber || null

  return {
    ...row,
    _id: id,
    id,
    UserId: id,
    userId: id,
    name: row.Name,
    Name: row.Name,
    email: row.Email,
    Email: row.Email,
    role: row.Role,
    Role: row.Role,
    avatar: row.Avatar || '',
    Avatar: row.Avatar || '',
    phone: row.Phone || '',
    Phone: row.Phone || '',
    isActive: (row.IsActive === true || row.IsActive === 1 || row.IsActive === '1') ? 1 : 0,
    IsActive: (row.IsActive === true || row.IsActive === 1 || row.IsActive === '1') ? 1 : 0,
    isMigrated: (row.IsMigrated === true || row.IsMigrated === 1 || row.IsMigrated === '1') ? 1 : 0,
    IsMigrated: (row.IsMigrated === true || row.IsMigrated === 1 || row.IsMigrated === '1') ? 1 : 0,

    otpHash: row.OtpHash || null,
    OtpHash: row.OtpHash || null,
    otpExpiresAt: row.OtpExpiresAt || null,
    OtpExpiresAt: row.OtpExpiresAt || null,
    otpPurpose: row.OtpPurpose || null,
    OtpPurpose: row.OtpPurpose || null,
    otpVerified: Boolean(row.OtpVerified),
    OtpVerified: Boolean(row.OtpVerified),

    createdAt: row.CreatedAt,
    CreatedAt: row.CreatedAt,
    updatedAt: row.UpdatedAt,
    UpdatedAt: row.UpdatedAt,

    studentId: studentId || null,
    StudentId: studentId || null,
    staffId: row.StaffId || null,
    StaffId: row.StaffId || null,
    adminId: row.AdminId || null,
    AdminId: row.AdminId || null,

    regnum,
    Regnum: regnum,
    registerNumber: regnum,

    studentRefId: studentId,
    StudentRefId: studentId,
    studentUniqueId: studentId,
    StudentUniqueId: studentId,
    uniqueId: studentId,
    UniqueId: studentId,
    studentCode: studentId,
    StudentCode: studentId,

    deptId: departmentId,
    DeptId: departmentId,
    department: departmentName,
    Department: departmentName,
    departmentName,
    DepartmentName: departmentName,
    departmentId,
    DepartmentId: departmentId,
    departmentCode: row.DepartmentCode || '',
    DepartmentCode: row.DepartmentCode || '',
    prefixCode: row.PrefixCode || '',
    PrefixCode: row.PrefixCode || '',

    yearId,
    YearId: yearId,
    yearName,
    YearName: yearName,
    yearCode,
    YearCode: yearCode,
    yearNumber,
    YearNumber: yearNumber,
    batch,
    Batch: batch,
    semester,
    Semester: semester,

    designation: row.Designation || (row.Role === ROLES.STAFF ? 'Staff' : ''),
    Designation: row.Designation || (row.Role === ROLES.STAFF ? 'Staff' : ''),

    adminLevel: row.AdminLevel || (row.Role === ROLES.ADMIN ? 'superadmin' : ''),
    AdminLevel: row.AdminLevel || (row.Role === ROLES.ADMIN ? 'superadmin' : ''),
  }
}

const STUDENT_LIST_SELECT_SQL = `
  SELECT 
    s.StudentId AS Id, s.StudentId, NULL AS StaffId, NULL AS AdminId,
    s.Name, s.Email, 'student' AS Role, '' AS Avatar, s.Phone, s.IsActive,
    s.IsMigrated,
    s.CreatedAt, s.UpdatedAt,
    s.Regnum AS StudentRegnum, s.Batch AS StudentBatch,
    s.Semester AS StudentSemester, s.DepartmentId AS StudentDeptId,
    s.YearId, y.YearName, y.YearCode, y.YearNumber,
    NULL AS StaffRegnum, NULL AS Designation, NULL AS StaffDeptId,
    NULL AS AdminLevel,
    d.DepartmentId, d.DepartmentName, d.DepartmentCode, d.PrefixCode
  FROM Students s
  LEFT JOIN Years y ON s.YearId = y.YearId
  LEFT JOIN Departments d ON s.DepartmentId = d.DepartmentId
`

const STAFF_LIST_SELECT_SQL = `
  SELECT 
    CAST(st.StaffId AS NVARCHAR(50)) AS Id, NULL AS StudentId, st.StaffId, NULL AS AdminId,
    st.Name, st.Email, 'staff' AS Role, st.Avatar, st.Phone, st.IsActive,
    0 AS IsMigrated,
    st.CreatedAt, st.UpdatedAt,
    NULL AS StudentRegnum, NULL AS StudentBatch,
    NULL AS StudentSemester, NULL AS StudentDeptId,
    NULL AS YearId, NULL AS YearName, NULL AS YearCode, NULL AS YearNumber,
    st.Regnum AS StaffRegnum, st.Designation, st.DepartmentId AS StaffDeptId,
    NULL AS AdminLevel,
    d.DepartmentId, d.DepartmentName, d.DepartmentCode, d.PrefixCode
  FROM Staff st
  LEFT JOIN Departments d ON st.DepartmentId = d.DepartmentId
`

const STUDENT_SELECT_SQL = `
  SELECT 
    s.StudentId AS Id, s.StudentId, NULL AS StaffId, NULL AS AdminId,
    s.Name, s.Email, s.Password, 'student' AS Role, '' AS Avatar, s.Phone, s.IsActive,
    s.IsMigrated,
    NULL AS OtpHash, NULL AS OtpExpiresAt, NULL AS OtpPurpose, 0 AS OtpVerified, s.CreatedAt, s.UpdatedAt,
    s.Regnum AS StudentRegnum, s.Batch AS StudentBatch,
    s.Semester AS StudentSemester, s.DepartmentId AS StudentDeptId,
    s.YearId, y.YearName, y.YearCode, y.YearNumber,
    NULL AS StaffRegnum, NULL AS Designation, NULL AS StaffDeptId,
    NULL AS AdminLevel,
    d.DepartmentId, d.DepartmentName, d.DepartmentCode, d.PrefixCode
  FROM Students s
  LEFT JOIN Years y ON s.YearId = y.YearId
  LEFT JOIN Departments d ON s.DepartmentId = d.DepartmentId
`

const STAFF_SELECT_SQL = `
  SELECT 
    CAST(st.StaffId AS NVARCHAR(50)) AS Id, NULL AS StudentId, st.StaffId, NULL AS AdminId,
    st.Name, st.Email, st.Password, 'staff' AS Role, st.Avatar, st.Phone, st.IsActive,
    0 AS IsMigrated,
    st.OtpHash, st.OtpExpiresAt, st.OtpPurpose, st.OtpVerified, st.CreatedAt, st.UpdatedAt,
    NULL AS StudentRegnum, NULL AS StudentBatch,
    NULL AS StudentSemester, NULL AS StudentDeptId,
    NULL AS YearId, NULL AS YearName, NULL AS YearCode, NULL AS YearNumber,
    st.Regnum AS StaffRegnum, st.Designation, st.DepartmentId AS StaffDeptId,
    NULL AS AdminLevel,
    d.DepartmentId, d.DepartmentName, d.DepartmentCode, d.PrefixCode
  FROM Staff st
  LEFT JOIN Departments d ON st.DepartmentId = d.DepartmentId
`

const ADMIN_SELECT_SQL = `
  SELECT 
    CAST(a.AdminId AS NVARCHAR(50)) AS Id, NULL AS StudentId, NULL AS StaffId, a.AdminId,
    a.Name, a.Email, a.Password, 'admin' AS Role, a.Avatar, a.Phone, a.IsActive,
    0 AS IsMigrated,
    NULL AS OtpHash, NULL AS OtpExpiresAt, NULL AS OtpPurpose, 0 AS OtpVerified, a.CreatedAt, a.UpdatedAt,
    NULL AS StudentRegnum, NULL AS StudentBatch,
    NULL AS StudentSemester, NULL AS StudentDeptId,
    NULL AS YearId, NULL AS YearName, NULL AS YearCode, NULL AS YearNumber,
    NULL AS StaffRegnum, NULL AS Designation, NULL AS StaffDeptId,
    a.AdminLevel,
    NULL AS DepartmentId, NULL AS DepartmentName, NULL AS DepartmentCode, NULL AS PrefixCode
  FROM Admins a
`

// Unified query used only when role filter is omitted
const UNIFIED_ACCOUNTS_CTE = `
  WITH UnifiedAccounts AS (
    ${STUDENT_SELECT_SQL}
    UNION ALL
    ${STAFF_SELECT_SQL}
    UNION ALL
    ${ADMIN_SELECT_SQL}
  )
`

exports.createUser = async ({
  name,
  email,
  password,
  regnum,
  role = ROLES.STUDENT,
  department,
  departmentId,
  phone,
  batch,
  semester,
  yearId,
  year,
  avatar,
  designation,
  adminLevel,
}) => {
  const pool = await getPool()
  const transaction = new sql.Transaction(pool)
  await transaction.begin()

  try {
    const userRole = (role || ROLES.STUDENT).toLowerCase()

    // 1. Resolve Department from O(1) Map cache first
    let resolvedDeptId = departmentId ? Number(departmentId) : null
    let cachedDept = resolvedDeptId ? await departmentRepository.getDepartmentById(resolvedDeptId) : null

    if (!resolvedDeptId && department) {
      cachedDept =
        (await departmentRepository.getDepartmentByName(department)) ||
        (await departmentRepository.getDepartmentByCode(department))
      if (cachedDept) {
        resolvedDeptId = cachedDept.DepartmentId
      } else {
        const deptReq = new sql.Request(transaction)
        const deptResult = await deptReq
          .input('DeptName', sql.NVarChar(100), department.trim())
          .query(`SELECT DepartmentId FROM Departments WHERE LOWER(DepartmentName) = LOWER(@DeptName)`)
        if (deptResult.recordset.length > 0) {
          resolvedDeptId = deptResult.recordset[0].DepartmentId
        }
      }
    }

    if (!resolvedDeptId && userRole === ROLES.STUDENT) {
      const allDepts = await departmentRepository.getAllDepartments()
      if (allDepts.length > 0) {
        cachedDept = allDepts[0]
        resolvedDeptId = cachedDept.DepartmentId
      }
    }

    let createdId = null

    // 2. Insert Directly into Standalone Entity Tables
    if (userRole === ROLES.STUDENT) {
      const prefix = cachedDept?.PrefixCode || 'CSR'

      const seqReq = new sql.Request(transaction)
      const seqResult = await seqReq
        .input('PrefixPattern', sql.VarChar(15), `${prefix}%`)
        .input('PrefixLen', sql.Int, prefix.length)
        .query(`
          SELECT MAX(CAST(SUBSTRING(StudentId, @PrefixLen + 1, 10) AS INT)) AS MaxSeq
          FROM Students
          WHERE StudentId LIKE @PrefixPattern
            AND ISNUMERIC(SUBSTRING(StudentId, @PrefixLen + 1, 10)) = 1
        `)

      const nextSeq = (seqResult.recordset[0]?.MaxSeq || 0) + 1
      const studentId = `${prefix}${String(nextSeq).padStart(3, '0')}`
      const normalizedRegnum = (regnum && regnum.trim()) || `REG-${Date.now()}`

      // O(1) Year ID resolution from cached Year index
      let resolvedYearId = null
      if (yearId !== undefined && yearId !== null) {
        resolvedYearId = await yearRepository.resolveYearId(yearId)
      } else if (year !== undefined && year !== null) {
        resolvedYearId = await yearRepository.resolveYearId(year)
      } else if (semester) {
        const semNum = Number(semester)
        const yrNum = semNum <= 2 ? 1 : semNum <= 4 ? 2 : semNum <= 6 ? 3 : 4
        resolvedYearId = await yearRepository.resolveYearId(yrNum)
      }
      if (!resolvedYearId) {
        resolvedYearId = await yearRepository.resolveYearId(1)
      }

      const studentReq = new sql.Request(transaction)
      await studentReq
        .input('StudentId', sql.NVarChar(50), studentId)
        .input('DepartmentId', sql.Int, resolvedDeptId)
        .input('YearId', sql.Int, resolvedYearId)
        .input('Name', sql.NVarChar(100), name)
        .input('Regnum', sql.NVarChar(50), normalizedRegnum)
        .input('Email', sql.NVarChar(255), email)
        .input('Phone', sql.NVarChar(20), phone || '')
        .input('Password', sql.NVarChar(255), password)
        .input('Batch', sql.NVarChar(20), batch || '')
        .input('Semester', sql.TinyInt, semester ? Number(semester) : null)
        .query(`
          INSERT INTO Students (
            StudentId, DepartmentId, YearId,
            Name, Regnum, Email, Phone, Password, Batch, Semester, IsActive, IsMigrated
          )
          VALUES (
            @StudentId, @DepartmentId, @YearId,
            @Name, @Regnum, @Email, @Phone, @Password, @Batch, @Semester, 1, 0
          )
        `)
      createdId = studentId
    } else if (userRole === ROLES.STAFF) {
      const normalizedRegnum = (regnum && regnum.trim()) || `EGSP${Date.now().toString().slice(-4)}`
      const staffReq = new sql.Request(transaction)
      const staffResult = await staffReq
        .input('DepartmentId', sql.Int, resolvedDeptId)
        .input('Name', sql.NVarChar(100), name)
        .input('Email', sql.NVarChar(255), email)
        .input('Phone', sql.NVarChar(20), phone || '')
        .input('Password', sql.NVarChar(255), password)
        .input('Avatar', sql.NVarChar(500), avatar || '')
        .input('Regnum', sql.NVarChar(50), normalizedRegnum)
        .input('Designation', sql.NVarChar(100), designation || 'Staff')
        .query(`
          INSERT INTO Staff (
            DepartmentId, Name, Email, Phone, Password, Avatar, Regnum, Designation, IsActive
          )
          OUTPUT INSERTED.StaffId
          VALUES (
            @DepartmentId, @Name, @Email, @Phone, @Password, @Avatar, @Regnum, @Designation, 1
          )
        `)
      createdId = String(staffResult.recordset[0].StaffId)
    } else if (userRole === ROLES.ADMIN) {
      const adminReq = new sql.Request(transaction)
      const adminResult = await adminReq
        .input('Name', sql.NVarChar(100), name)
        .input('Email', sql.NVarChar(255), email)
        .input('Phone', sql.NVarChar(20), phone || '')
        .input('Password', sql.NVarChar(255), password)
        .input('Avatar', sql.NVarChar(500), avatar || '')
        .input('AdminLevel', sql.NVarChar(50), adminLevel || 'superadmin')
        .query(`
          INSERT INTO Admins (
            Name, Email, Phone, Password, Avatar, AdminLevel, IsActive
          )
          OUTPUT INSERTED.AdminId
          VALUES (
            @Name, @Email, @Phone, @Password, @Avatar, @AdminLevel, 1
          )
        `)
      createdId = String(adminResult.recordset[0].AdminId)
    }

    await transaction.commit()
    invalidateUserCache(createdId)

    return await exports.findUserById(createdId, userRole)
  } catch (error) {
    await transaction.rollback()
    throw error
  }
}

/**
 * Queries Students, Staff, and Admins in parallel using SARGable UNIQUE index seeks.
 */
exports.findUserByEmail = async (email) => {
  if (!email) return null
  const normalizedEmail = email.trim().toLowerCase()
  const pool = await getPool()

  const [studentRes, staffRes, adminRes] = await Promise.all([
    pool.request()
      .input('Email', sql.NVarChar(255), normalizedEmail)
      .query(`${STUDENT_SELECT_SQL} WHERE s.Email = @Email`),
    pool.request()
      .input('Email', sql.NVarChar(255), normalizedEmail)
      .query(`${STAFF_SELECT_SQL} WHERE st.Email = @Email`),
    pool.request()
      .input('Email', sql.NVarChar(255), normalizedEmail)
      .query(`${ADMIN_SELECT_SQL} WHERE a.Email = @Email`),
  ])

  const row =
    staffRes.recordset[0] ||
    studentRes.recordset[0] ||
    adminRes.recordset[0] ||
    null

  return formatUser(row)
}

/**
 * O(1) cached user lookup by ID + role-targeted single-table query on cache miss.
 */
exports.findUserById = async (userId, role = null) => {
  if (userId === undefined || userId === null || userId === '') return null
  const idStr = String(userId).trim()
  const normalizedRole = role ? String(role).trim().toLowerCase() : null

  if ((idStr === '0' || idStr === '000000000000000000000000') && (!normalizedRole || normalizedRole === ROLES.ADMIN)) {
    return {
      _id: '0',
      id: '0',
      UserId: '0',
      userId: '0',
      name: 'Administrator',
      Name: 'Administrator',
      email: 'admin@egspec.edu',
      Email: 'admin@egspec.edu',
      role: ROLES.ADMIN,
      Role: ROLES.ADMIN,
      isActive: 1,
      IsActive: 1,
    }
  }

  const cacheKey = `${normalizedRole || 'any'}:${idStr}`
  return userByIdCache.getOrLoad(cacheKey, async () => {
    const pool = await getPool()

    if (normalizedRole === ROLES.STUDENT) {
      const result = await pool.request()
        .input('Id', sql.NVarChar(50), idStr)
        .query(`${STUDENT_SELECT_SQL} WHERE s.StudentId = @Id`)
      return formatUser(result.recordset[0])
    }

    if (normalizedRole === ROLES.STAFF) {
      const numId = Number(idStr)
      if (!Number.isInteger(numId) || numId <= 0) return null
      const result = await pool.request()
        .input('Id', sql.Int, numId)
        .query(`${STAFF_SELECT_SQL} WHERE st.StaffId = @Id`)
      return formatUser(result.recordset[0])
    }

    if (normalizedRole === ROLES.ADMIN) {
      const numId = Number(idStr)
      if (!Number.isInteger(numId) || numId <= 0) return null
      const result = await pool.request()
        .input('Id', sql.Int, numId)
        .query(`${ADMIN_SELECT_SQL} WHERE a.AdminId = @Id`)
      return formatUser(result.recordset[0])
    }

    // Role unknown: query applicable entity tables in parallel using PK seeks
    const isNumeric = /^\d+$/.test(idStr)
    if (!isNumeric) {
      const studentRes = await pool.request()
        .input('Id', sql.NVarChar(50), idStr)
        .query(`${STUDENT_SELECT_SQL} WHERE s.StudentId = @Id`)
      return formatUser(studentRes.recordset[0])
    }

    const numId = Number(idStr)
    const [studentRes, staffRes, adminRes] = await Promise.all([
      pool.request().input('Id', sql.NVarChar(50), idStr).query(`${STUDENT_SELECT_SQL} WHERE s.StudentId = @Id`),
      pool.request().input('Id', sql.Int, numId).query(`${STAFF_SELECT_SQL} WHERE st.StaffId = @Id`),
      pool.request().input('Id', sql.Int, numId).query(`${ADMIN_SELECT_SQL} WHERE a.AdminId = @Id`),
    ])

    return formatUser(studentRes.recordset[0] || staffRes.recordset[0] || adminRes.recordset[0])
  })
}

exports.findUserByRegnum = async (regnum) => {
  if (!regnum) return null
  const normalized = regnum.trim().toUpperCase()
  const pool = await getPool()

  const [studentRes, staffRes] = await Promise.all([
    pool.request()
      .input('Regnum', sql.NVarChar(50), normalized)
      .query(`${STUDENT_SELECT_SQL} WHERE s.Regnum = @Regnum OR s.StudentId = @Regnum`),
    pool.request()
      .input('Regnum', sql.NVarChar(50), normalized)
      .query(`${STAFF_SELECT_SQL} WHERE st.Regnum = @Regnum`),
  ])

  return formatUser(studentRes.recordset[0] || staffRes.recordset[0])
}

exports.findStudentByUniqueId = async (studentUniqueId) => {
  if (!studentUniqueId) return null
  const normalized = studentUniqueId.trim().toUpperCase()
  const pool = await getPool()
  const result = await pool.request()
    .input('UniqueId', sql.NVarChar(50), normalized)
    .query(`${STUDENT_SELECT_SQL} WHERE s.StudentId = @UniqueId OR s.Regnum = @UniqueId`)
  return formatUser(result.recordset[0])
}

exports.findStudentByRefId = async (refId) => {
  return exports.findStudentByUniqueId(refId)
}

exports.updateUser = async (userId, fields, role = null) => {
  const pool = await getPool()
  const idStr = String(userId).trim()

  let resolvedRole = role ? role.toLowerCase() : null
  if (!resolvedRole) {
    const existing = await exports.findUserById(idStr)
    if (!existing) throw new Error('User not found')
    resolvedRole = existing.Role || existing.role
  }

  let resolvedDeptId = fields.departmentId ? Number(fields.departmentId) : undefined
  if (resolvedDeptId === undefined && fields.department) {
    const dept =
      (await departmentRepository.getDepartmentByName(fields.department)) ||
      (await departmentRepository.getDepartmentByCode(fields.department))
    if (dept) {
      resolvedDeptId = dept.DepartmentId
    }
  }

  if (resolvedRole === ROLES.STUDENT) {
    const req = pool.request().input('StudentId', sql.NVarChar(50), idStr)
    const setClauses = []

    if (fields.name !== undefined) {
      req.input('Name', sql.NVarChar(100), fields.name)
      setClauses.push('Name = @Name')
    }
    if (fields.email !== undefined) {
      req.input('Email', sql.NVarChar(255), fields.email)
      setClauses.push('Email = @Email')
    }
    if (fields.password !== undefined) {
      req.input('Password', sql.NVarChar(255), fields.password)
      setClauses.push('Password = @Password')
    }
    if (fields.phone !== undefined) {
      req.input('Phone', sql.NVarChar(20), fields.phone || '')
      setClauses.push('Phone = @Phone')
    }
    if (fields.isActive !== undefined) {
      req.input('IsActive', sql.Bit, (fields.isActive === 1 || fields.isActive === true || fields.isActive === '1') ? 1 : 0)
      setClauses.push('IsActive = @IsActive')
    }
    if (fields.isMigrated !== undefined) {
      req.input('IsMigrated', sql.Bit, (fields.isMigrated === 1 || fields.isMigrated === true || fields.isMigrated === '1') ? 1 : 0)
      setClauses.push('IsMigrated = @IsMigrated')
    }
    if (resolvedDeptId !== undefined) {
      req.input('DepartmentId', sql.Int, resolvedDeptId)
      setClauses.push('DepartmentId = @DepartmentId')
    }
    if (fields.regnum !== undefined) {
      req.input('Regnum', sql.NVarChar(50), fields.regnum.trim().toUpperCase())
      setClauses.push('Regnum = @Regnum')
    }
    if (fields.yearId !== undefined || fields.year !== undefined) {
      const resolvedYear = await yearRepository.resolveYearId(fields.yearId || fields.year)
      req.input('YearId', sql.Int, resolvedYear)
      setClauses.push('YearId = @YearId')
    }
    if (fields.batch !== undefined) {
      req.input('Batch', sql.NVarChar(20), fields.batch)
      setClauses.push('Batch = @Batch')
    }
    if (fields.semester !== undefined) {
      req.input('Semester', sql.TinyInt, fields.semester ? Number(fields.semester) : null)
      setClauses.push('Semester = @Semester')
    }

    if (setClauses.length > 0) {
      setClauses.push('UpdatedAt = SYSUTCDATETIME()')
      await req.query(`
        UPDATE Students
        SET ${setClauses.join(', ')}
        WHERE StudentId = @StudentId
      `)
    }
  } else if (resolvedRole === ROLES.STAFF) {
    const req = pool.request().input('StaffId', sql.Int, Number(idStr))
    const setClauses = []

    if (fields.name !== undefined) {
      req.input('Name', sql.NVarChar(100), fields.name)
      setClauses.push('Name = @Name')
    }
    if (fields.email !== undefined) {
      req.input('Email', sql.NVarChar(255), fields.email)
      setClauses.push('Email = @Email')
    }
    if (fields.password !== undefined) {
      req.input('Password', sql.NVarChar(255), fields.password)
      setClauses.push('Password = @Password')
    }
    if (fields.phone !== undefined) {
      req.input('Phone', sql.NVarChar(20), fields.phone || '')
      setClauses.push('Phone = @Phone')
    }
    if (fields.avatar !== undefined) {
      req.input('Avatar', sql.NVarChar(500), fields.avatar || '')
      setClauses.push('Avatar = @Avatar')
    }
    if (fields.isActive !== undefined) {
      req.input('IsActive', sql.Bit, fields.isActive ? 1 : 0)
      setClauses.push('IsActive = @IsActive')
    }
    if (resolvedDeptId !== undefined) {
      req.input('DepartmentId', sql.Int, resolvedDeptId)
      setClauses.push('DepartmentId = @DepartmentId')
    }
    if (fields.regnum !== undefined) {
      req.input('Regnum', sql.NVarChar(50), fields.regnum.trim().toUpperCase())
      setClauses.push('Regnum = @Regnum')
    }
    if (fields.designation !== undefined) {
      req.input('Designation', sql.NVarChar(100), fields.designation)
      setClauses.push('Designation = @Designation')
    }

    if (setClauses.length > 0) {
      setClauses.push('UpdatedAt = SYSUTCDATETIME()')
      await req.query(`
        UPDATE Staff
        SET ${setClauses.join(', ')}
        WHERE StaffId = @StaffId
      `)
    }
  } else if (resolvedRole === ROLES.ADMIN) {
    const req = pool.request().input('AdminId', sql.Int, Number(idStr))
    const setClauses = []

    if (fields.name !== undefined) {
      req.input('Name', sql.NVarChar(100), fields.name)
      setClauses.push('Name = @Name')
    }
    if (fields.email !== undefined) {
      req.input('Email', sql.NVarChar(255), fields.email)
      setClauses.push('Email = @Email')
    }
    if (fields.password !== undefined) {
      req.input('Password', sql.NVarChar(255), fields.password)
      setClauses.push('Password = @Password')
    }
    if (fields.phone !== undefined) {
      req.input('Phone', sql.NVarChar(20), fields.phone || '')
      setClauses.push('Phone = @Phone')
    }
    if (fields.avatar !== undefined) {
      req.input('Avatar', sql.NVarChar(500), fields.avatar || '')
      setClauses.push('Avatar = @Avatar')
    }
    if (fields.isActive !== undefined) {
      req.input('IsActive', sql.Bit, fields.isActive ? 1 : 0)
      setClauses.push('IsActive = @IsActive')
    }
    if (fields.adminLevel !== undefined) {
      req.input('AdminLevel', sql.NVarChar(50), fields.adminLevel)
      setClauses.push('AdminLevel = @AdminLevel')
    }

    if (setClauses.length > 0) {
      setClauses.push('UpdatedAt = SYSUTCDATETIME()')
      await req.query(`
        UPDATE Admins
        SET ${setClauses.join(', ')}
        WHERE AdminId = @AdminId
      `)
    }
  }

  invalidateUserCache(idStr)
  return await exports.findUserById(idStr, resolvedRole)
}

exports.updateOtp = async (userId, { otpHash, otpExpiresAt, otpPurpose, otpVerified }, role = null) => {
  const pool = await getPool()
  const idStr = String(userId).trim()

  let resolvedRole = role ? role.toLowerCase() : null
  if (!resolvedRole) {
    const existing = await exports.findUserById(idStr)
    if (!existing) throw new Error('User not found')
    resolvedRole = existing.Role || existing.role
  }

  if (resolvedRole === ROLES.STAFF) {
    await pool.request()
      .input('Id', sql.Int, Number(idStr))
      .input('OtpHash', sql.NVarChar(255), otpHash || null)
      .input('OtpExpiresAt', sql.DateTime2, otpExpiresAt || null)
      .input('OtpPurpose', sql.VarChar(20), otpPurpose || null)
      .input('OtpVerified', sql.Bit, otpVerified ? 1 : 0)
      .query(`
        UPDATE Staff
        SET OtpHash = @OtpHash,
            OtpExpiresAt = @OtpExpiresAt,
            OtpPurpose = @OtpPurpose,
            OtpVerified = @OtpVerified,
            UpdatedAt = SYSUTCDATETIME()
        WHERE StaffId = @Id
      `)
  }

  invalidateUserCache(idStr)
  return await exports.findUserById(idStr, resolvedRole)
}

/**
 * Role-targeted table queries instead of scanning a 3-way UNION ALL CTE.
 */
exports.getAllUsers = async ({ role, department, departmentId, yearId, year, semester, search, isActive, page, limit } = {}) => {
  const pool = await getPool()
  const request = pool.request()
  const conditions = []
  const normalizedRole = role ? role.toLowerCase() : null

  // Resolve department name via cached O(1) Map so SQL uses indexed DepartmentId seek
  let resolvedDeptId = departmentId ? Number(departmentId) : null
  if (!resolvedDeptId && department) {
    const cachedDept =
      (await departmentRepository.getDepartmentByName(department)) ||
      (await departmentRepository.getDepartmentByCode(department))
    if (cachedDept) {
      resolvedDeptId = cachedDept.DepartmentId
    }
  }

  // Targeted single-table query for Student / Staff / Admin
  if (normalizedRole === ROLES.STUDENT) {
    if (resolvedDeptId) {
      request.input('DeptId', sql.Int, resolvedDeptId)
      conditions.push('s.DepartmentId = @DeptId')
    } else if (department) {
      request.input('Department', sql.NVarChar(100), department.trim())
      conditions.push('LOWER(d.DepartmentName) = LOWER(@Department)')
    }
    if (yearId) {
      request.input('YearId', sql.Int, Number(yearId))
      conditions.push('s.YearId = @YearId')
    } else if (year) {
      request.input('YearParam', sql.NVarChar(50), `%${year}%`)
      conditions.push('(y.YearName LIKE @YearParam OR y.YearCode LIKE @YearParam OR CAST(y.YearNumber AS VARCHAR) = @YearParam)')
    }
    if (semester) {
      request.input('Semester', sql.TinyInt, Number(semester))
      conditions.push('s.Semester = @Semester')
    }
    if (isActive !== undefined) {
      request.input('IsActive', sql.Bit, isActive ? 1 : 0)
      conditions.push('s.IsActive = @IsActive')
    }
    if (search) {
      request.input('Search', sql.NVarChar(100), `%${search.trim()}%`)
      conditions.push('(s.Name LIKE @Search OR s.Email LIKE @Search OR s.Regnum LIKE @Search OR s.StudentId LIKE @Search)')
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''

    if (page !== undefined || limit !== undefined) {
      const pageNum = Math.max(1, Number(page) || 1)
      const limitNum = Math.max(1, Number(limit) || 50)
      request.input('Offset', sql.Int, (pageNum - 1) * limitNum)
      request.input('PageLimit', sql.Int, limitNum)

      const result = await request.query(`
        SELECT 
          s.StudentId AS Id, s.StudentId, NULL AS StaffId, NULL AS AdminId,
          s.Name, s.Email, 'student' AS Role, '' AS Avatar, s.Phone, s.IsActive,
          s.IsMigrated,
          s.CreatedAt, s.UpdatedAt,
          s.Regnum AS StudentRegnum, s.Batch AS StudentBatch,
          s.Semester AS StudentSemester, s.DepartmentId AS StudentDeptId,
          s.YearId, y.YearName, y.YearCode, y.YearNumber,
          NULL AS StaffRegnum, NULL AS Designation, NULL AS StaffDeptId,
          NULL AS AdminLevel,
          d.DepartmentId, d.DepartmentName, d.DepartmentCode, d.PrefixCode,
          COUNT(*) OVER() AS TotalRowsCount
        FROM Students s
        LEFT JOIN Years y ON s.YearId = y.YearId
        LEFT JOIN Departments d ON s.DepartmentId = d.DepartmentId
        ${whereClause}
        ORDER BY s.CreatedAt DESC
        OFFSET @Offset ROWS FETCH NEXT @PageLimit ROWS ONLY
      `)
      const totalCount = result.recordset.length > 0 ? result.recordset[0].TotalRowsCount : 0
      return {
        users: result.recordset.map(formatUser),
        totalCount,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(totalCount / limitNum),
      }
    }

    const result = await request.query(`
      ${STUDENT_LIST_SELECT_SQL}
      ${whereClause}
      ORDER BY s.CreatedAt DESC
    `)
    return result.recordset.map(formatUser)
  }

  if (normalizedRole === ROLES.STAFF) {
    if (resolvedDeptId) {
      request.input('DeptId', sql.Int, resolvedDeptId)
      conditions.push('st.DepartmentId = @DeptId')
    } else if (department) {
      request.input('Department', sql.NVarChar(100), department.trim())
      conditions.push('LOWER(d.DepartmentName) = LOWER(@Department)')
    }
    if (isActive !== undefined) {
      request.input('IsActive', sql.Bit, isActive ? 1 : 0)
      conditions.push('st.IsActive = @IsActive')
    }
    if (search) {
      request.input('Search', sql.NVarChar(100), `%${search.trim()}%`)
      conditions.push('(st.Name LIKE @Search OR st.Email LIKE @Search OR st.Regnum LIKE @Search OR CAST(st.StaffId AS NVARCHAR(50)) LIKE @Search)')
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''

    if (page !== undefined || limit !== undefined) {
      const pageNum = Math.max(1, Number(page) || 1)
      const limitNum = Math.max(1, Number(limit) || 50)
      request.input('Offset', sql.Int, (pageNum - 1) * limitNum)
      request.input('PageLimit', sql.Int, limitNum)

      const result = await request.query(`
        SELECT 
          CAST(st.StaffId AS NVARCHAR(50)) AS Id, NULL AS StudentId, st.StaffId, NULL AS AdminId,
          st.Name, st.Email, 'staff' AS Role, st.Avatar, st.Phone, st.IsActive,
          0 AS IsMigrated,
          st.CreatedAt, st.UpdatedAt,
          NULL AS StudentRegnum, NULL AS StudentBatch,
          NULL AS StudentSemester, NULL AS StudentDeptId,
          NULL AS YearId, NULL AS YearName, NULL AS YearCode, NULL AS YearNumber,
          st.Regnum AS StaffRegnum, st.Designation, st.DepartmentId AS StaffDeptId,
          NULL AS AdminLevel,
          d.DepartmentId, d.DepartmentName, d.DepartmentCode, d.PrefixCode,
          COUNT(*) OVER() AS TotalRowsCount
        FROM Staff st
        LEFT JOIN Departments d ON st.DepartmentId = d.DepartmentId
        ${whereClause}
        ORDER BY st.CreatedAt DESC
        OFFSET @Offset ROWS FETCH NEXT @PageLimit ROWS ONLY
      `)
      const totalCount = result.recordset.length > 0 ? result.recordset[0].TotalRowsCount : 0
      return {
        users: result.recordset.map(formatUser),
        totalCount,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(totalCount / limitNum),
      }
    }

    const result = await request.query(`
      ${STAFF_LIST_SELECT_SQL}
      ${whereClause}
      ORDER BY st.CreatedAt DESC
    `)
    return result.recordset.map(formatUser)
  }

  // Fallback unified path when role is 'admin' or unspecified
  if (normalizedRole) {
    request.input('Role', sql.VarChar(10), normalizedRole)
    conditions.push('Role = @Role')
  }
  if (resolvedDeptId) {
    request.input('DeptId', sql.Int, resolvedDeptId)
    conditions.push('(DepartmentId = @DeptId OR StudentDeptId = @DeptId)')
  } else if (department) {
    request.input('Department', sql.NVarChar(100), department.trim())
    conditions.push('LOWER(DepartmentName) = LOWER(@Department)')
  }
  if (yearId) {
    request.input('YearId', sql.Int, Number(yearId))
    conditions.push('YearId = @YearId')
  } else if (year) {
    request.input('YearParam', sql.NVarChar(50), `%${year}%`)
    conditions.push('(YearName LIKE @YearParam OR YearCode LIKE @YearParam OR CAST(YearNumber AS VARCHAR) = @YearParam)')
  }
  if (isActive !== undefined) {
    request.input('IsActive', sql.Bit, isActive ? 1 : 0)
    conditions.push('IsActive = @IsActive')
  }
  if (search) {
    request.input('Search', sql.NVarChar(100), `%${search.trim()}%`)
    conditions.push(`
      (Name LIKE @Search 
       OR Email LIKE @Search 
       OR StudentRegnum LIKE @Search 
       OR Id LIKE @Search 
       OR StaffRegnum LIKE @Search)
    `)
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''

  if (page !== undefined || limit !== undefined) {
    const pageNum = Math.max(1, Number(page) || 1)
    const limitNum = Math.max(1, Number(limit) || 50)
    request.input('Offset', sql.Int, (pageNum - 1) * limitNum)
    request.input('PageLimit', sql.Int, limitNum)

    const result = await request.query(`
      ${UNIFIED_ACCOUNTS_CTE}
      SELECT *, COUNT(*) OVER() AS TotalRowsCount
      FROM UnifiedAccounts
      ${whereClause}
      ORDER BY CreatedAt DESC
      OFFSET @Offset ROWS FETCH NEXT @PageLimit ROWS ONLY
    `)

    const totalCount = result.recordset.length > 0 ? result.recordset[0].TotalRowsCount : 0
    return {
      users: result.recordset.map(formatUser),
      totalCount,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(totalCount / limitNum),
    }
  }

  const result = await request.query(`
    ${UNIFIED_ACCOUNTS_CTE}
    SELECT * FROM UnifiedAccounts
    ${whereClause}
    ORDER BY CreatedAt DESC
  `)
  return result.recordset.map(formatUser)
}

exports.deleteUser = async (userId, role = null) => {
  const pool = await getPool()
  const idStr = String(userId).trim()

  let resolvedRole = role ? role.toLowerCase() : null
  if (!resolvedRole) {
    const existing = await exports.findUserById(idStr)
    if (!existing) return false
    resolvedRole = existing.Role || existing.role
  }

  let result
  if (resolvedRole === ROLES.STUDENT) {
    result = await pool.request()
      .input('Id', sql.NVarChar(50), idStr)
      .query(`DELETE FROM Students WHERE StudentId = @Id`)
  } else if (resolvedRole === ROLES.STAFF) {
    result = await pool.request()
      .input('Id', sql.Int, Number(idStr))
      .query(`DELETE FROM Staff WHERE StaffId = @Id`)
  } else if (resolvedRole === ROLES.ADMIN) {
    result = await pool.request()
      .input('Id', sql.Int, Number(idStr))
      .query(`DELETE FROM Admins WHERE AdminId = @Id`)
  }

  invalidateUserCache(idStr)
  return result ? result.rowsAffected[0] > 0 : false
}

exports.invalidateUserCache = invalidateUserCache
exports.formatUser = formatUser
