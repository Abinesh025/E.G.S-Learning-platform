const userRepository = require('../repositories/userRepository')
const departmentRepository = require('../repositories/departmentRepository')
const materialRepository = require('../repositories/materialRepository')
const testRepository = require('../repositories/testRepository')
const submissionRepository = require('../repositories/submissionRepository')
const bulkStudentService = require('../services/bulkStudentService')
const bulkStaffService = require('../services/bulkStaffService')
const bulkMaterialService = require('../services/bulkMaterialService')
const bulkTestService = require('../services/bulkTestService')
const bulkResultService = require('../services/bulkResultService')
const { getPool } = require('../config/db')
const bcrypt = require('bcryptjs')
const { getIo } = require('../socket/chatSocket')
const { validateRegNum } = require('../utils/regNumValidator')
const { validateName } = require('../utils/nameValidator')
const { validatePassword } = require('../utils/passwordValidator')
const { ROLES } = require('../common')
const logger = require('../utils/logger')
const TTLCache = require('../utils/cache')
const fs = require('fs')

const dashboardStatsCache = new TTLCache({ defaultTtlMs: 20 * 1000, maxEntries: 4 })
const invalidateStatsCache = () => dashboardStatsCache.clear()

// ─────────────────────────────────────────────
// DASHBOARD STATS (GLOBAL & DEPARTMENT-WISE)
// ─────────────────────────────────────────────
exports.getDashboardStats = async (req, res) => {
  try {
    const data = await dashboardStatsCache.getOrLoad('admin_dashboard_stats', async () => {
      const pool = await getPool()

      // Execute grouped aggregations & cached department lookup in parallel
      const [
        staffByDeptRes,
        studentsByDeptRes,
        materialsByDeptRes,
        testsByDeptRes,
        resultsCountRes,
        allDepartments,
      ] = await Promise.all([
        pool.request().query(`SELECT DepartmentId, COUNT(*) AS cnt FROM Staff GROUP BY DepartmentId`),
        pool.request().query(`SELECT DepartmentId, COUNT(*) AS cnt FROM Students GROUP BY DepartmentId`),
        pool.request().query(`SELECT Department, COUNT(*) AS cnt FROM Materials GROUP BY Department`),
        pool.request().query(`SELECT Department, COUNT(*) AS cnt FROM Tests GROUP BY Department`),
        pool.request().query(`SELECT COUNT(*) AS cnt FROM Results`),
        departmentRepository.getAllDepartments(),
      ])

      // Build O(1) lookup Maps for single-pass merge
      const staffMap = new Map()
      let totalStaff = 0
      for (const row of staffByDeptRes.recordset) {
        const cnt = Number(row.cnt) || 0
        totalStaff += cnt
        if (row.DepartmentId != null) {
          staffMap.set(Number(row.DepartmentId), cnt)
        }
      }

      const studentMap = new Map()
      let totalStudents = 0
      for (const row of studentsByDeptRes.recordset) {
        const cnt = Number(row.cnt) || 0
        totalStudents += cnt
        if (row.DepartmentId != null) {
          studentMap.set(Number(row.DepartmentId), cnt)
        }
      }

      const materialMap = new Map()
      let totalMaterials = 0
      for (const row of materialsByDeptRes.recordset) {
        const cnt = Number(row.cnt) || 0
        totalMaterials += cnt
        const key = String(row.Department || '').trim().toLowerCase()
        if (key) materialMap.set(key, (materialMap.get(key) || 0) + cnt)
      }

      const testMap = new Map()
      let totalTests = 0
      for (const row of testsByDeptRes.recordset) {
        const cnt = Number(row.cnt) || 0
        totalTests += cnt
        const key = String(row.Department || '').trim().toLowerCase()
        if (key) testMap.set(key, (testMap.get(key) || 0) + cnt)
      }

      const totalResults = Number(resultsCountRes.recordset[0]?.cnt) || 0

      // Sort by DepartmentId ASC to match original ordering
      const sortedDepts = [...allDepartments].sort(
        (a, b) => Number(a.DepartmentId) - Number(b.DepartmentId)
      )

      const departments = sortedDepts.map((dept) => {
        const deptId = Number(dept.DepartmentId)
        const nameKey = String(dept.DepartmentName || '').trim().toLowerCase()
        const codeKey = String(dept.DepartmentCode || '').trim().toLowerCase()

        const staffCount = staffMap.get(deptId) || 0
        const studentCount = studentMap.get(deptId) || 0
        const materialCount =
          (nameKey ? materialMap.get(nameKey) || 0 : 0) +
          (codeKey && codeKey !== nameKey ? materialMap.get(codeKey) || 0 : 0)
        const testCount =
          (nameKey ? testMap.get(nameKey) || 0 : 0) +
          (codeKey && codeKey !== nameKey ? testMap.get(codeKey) || 0 : 0)

        return {
          departmentId: dept.DepartmentId,
          departmentName: dept.DepartmentName,
          departmentCode: dept.DepartmentCode,
          prefixCode: dept.PrefixCode,
          staffCount,
          studentCount,
          materialCount,
          testCount,
          totalMembers: staffCount + studentCount,
        }
      })

      return {
        totalStaff,
        totalStudents,
        totalMaterials,
        totalTests,
        totalResults,
        departments,
      }
    })

    res.status(200).json({
      success: true,
      data,
    })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
}

// ─────────────────────────────────────────────
// CREATE STAFF
// ─────────────────────────────────────────────
exports.createStaff = async (req, res) => {
  try {
    const { name, email, password, phone, department, regnum } = req.body

    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Name, email and password are required',
      })
    }

    const nameValidation = validateName(name)
    if (!nameValidation.valid) {
      return res.status(400).json({ success: false, message: nameValidation.message })
    }

    const trimmedRegnum = regnum && regnum.trim() ? regnum.trim().toUpperCase() : ''
    if (trimmedRegnum) {
      const regValidation = validateRegNum(trimmedRegnum, 'staff')
      if (!regValidation.valid) {
        return res.status(400).json({ success: false, message: regValidation.message })
      }
    }

    const [existing, regnumExists] = await Promise.all([
      userRepository.findUserByEmail(email),
      trimmedRegnum ? userRepository.findUserByRegnum(trimmedRegnum) : Promise.resolve(null),
    ])

    if (existing) {
      return res.status(400).json({ success: false, message: 'Email already exists' })
    }
    if (regnumExists) {
      return res.status(400).json({ success: false, message: 'Registration number already in use' })
    }

    const passwordValidation = validatePassword(password)
    if (!passwordValidation.valid) {
      return res.status(400).json({ success: false, message: passwordValidation.message })
    }

    const hashedPassword = await bcrypt.hash(password, 10)

    const staff = await userRepository.createUser({
      name,
      email,
      password: hashedPassword,
      phone,
      department,
      regnum: regnum ? regnum.trim().toUpperCase() : '',
      role: ROLES.STAFF,
    })

    const { Password, password: p, ...data } = staff

    const io = getIo()
    invalidateStatsCache()
    if (io) io.emit('data_changed', 'staff')

    res.status(201).json({
      success: true,
      message: 'Staff created',
      data,
    })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
}

// ─────────────────────────────────────────────
// UPDATE STAFF
// ─────────────────────────────────────────────
exports.updateStaff = async (req, res) => {
  try {
    const { name, email, phone, department, isActive, password, regnum } = req.body
    const updateData = {}

    if (name) {
      const nameValidation = validateName(name)
      if (!nameValidation.valid) {
        return res.status(400).json({ success: false, message: nameValidation.message })
      }
      updateData.name = name
    }

    if (email) {
      const exists = await userRepository.findUserByEmail(email)
      if (exists && exists._id !== Number(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Email already in use' })
      }
      updateData.email = email
    }

    if (phone !== undefined) updateData.phone = phone
    if (department !== undefined) updateData.department = department
    if (typeof isActive !== 'undefined') updateData.isActive = isActive

    if (regnum !== undefined) {
      if (regnum && regnum.trim()) {
        const regValidation = validateRegNum(regnum.trim(), 'staff')
        if (!regValidation.valid) {
          return res.status(400).json({ success: false, message: regValidation.message })
        }
        updateData.regnum = regnum.trim().toUpperCase()
      } else {
        updateData.regnum = ''
      }
    }

    if (password) {
      const passwordValidation = validatePassword(password)
      if (!passwordValidation.valid) {
        return res.status(400).json({ success: false, message: passwordValidation.message })
      }
      updateData.password = await bcrypt.hash(password, 10)
    }

    const staff = await userRepository.updateUser(Number(req.params.id), updateData)
    if (!staff) {
      return res.status(404).json({ success: false, message: 'Staff not found' })
    }

    const { Password, password: p, ...safeStaff } = staff

    const io = getIo()
    invalidateStatsCache()
    if (io) io.emit('data_changed', 'staff')

    res.status(200).json({
      success: true,
      message: 'Staff updated',
      data: safeStaff,
    })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
}

// ─────────────────────────────────────────────
// DELETE STAFF
// ─────────────────────────────────────────────
exports.deleteStaff = async (req, res) => {
  try {
    const deleted = await userRepository.deleteUser(Number(req.params.id))
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Staff not found' })
    }

    const io = getIo()
    invalidateStatsCache()
    if (io) io.emit('data_changed', 'staff')

    res.status(200).json({
      success: true,
      message: 'Staff deleted',
    })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
}

// ─────────────────────────────────────────────
// GET ALL STUDENTS
// ─────────────────────────────────────────────
exports.getAllStudents = async (req, res) => {
  try {
    const { page, limit, search, department, departmentId, yearId, year, isActive } = req.query
    if (page !== undefined || limit !== undefined) {
      const pageNum = Number(page) || 1
      const limitNum = Number(limit) || 50
      const result = await userRepository.getAllUsers({
        role: ROLES.STUDENT,
        search,
        department,
        departmentId,
        yearId,
        year,
        isActive,
        page: pageNum,
        limit: limitNum,
      })
      return res.status(200).json({
        success: true,
        count: result.users.length,
        total: result.totalCount,
        page: result.page,
        limit: result.limit,
        totalPages: result.totalPages,
        data: result.users,
      })
    }

    const students = await userRepository.getAllUsers({
      role: ROLES.STUDENT,
      search,
      department,
      departmentId,
      yearId,
      year,
      isActive,
    })
    res.status(200).json({
      success: true,
      count: students.length,
      data: students,
    })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
}

// ─────────────────────────────────────────────
// UPDATE STUDENT
// ─────────────────────────────────────────────
exports.updateStudent = async (req, res) => {
  try {
    const { name, email, regnum, phone, batch, department, isActive, password } = req.body
    const updateData = {}

    if (name) {
      const nameValidation = validateName(name)
      if (!nameValidation.valid) {
        return res.status(400).json({ success: false, message: nameValidation.message })
      }
      updateData.name = name
    }

    if (email) {
      const exists = await userRepository.findUserByEmail(email)
      if (exists && exists._id !== Number(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Email already in use' })
      }
      updateData.email = email
    }

    if (phone !== undefined) updateData.phone = phone
    if (batch !== undefined) updateData.batch = batch
    if (department !== undefined) updateData.department = department
    if (typeof isActive !== 'undefined') updateData.isActive = isActive
    if (req.body.yearId !== undefined) updateData.yearId = req.body.yearId
    if (req.body.year !== undefined) updateData.year = req.body.year
    if (req.body.semester !== undefined) updateData.semester = req.body.semester

    if (regnum) {
      const regValidation = validateRegNum(regnum, 'student')
      if (!regValidation.valid) {
        return res.status(400).json({ success: false, message: regValidation.message })
      }
      const regnumExists = await userRepository.findUserByRegnum(regnum.trim().toUpperCase())
      if (regnumExists && regnumExists._id !== Number(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Registration number already in use' })
      }
      updateData.regnum = regnum.trim().toUpperCase()
    }

    if (password) {
      const passwordValidation = validatePassword(password)
      if (!passwordValidation.valid) {
        return res.status(400).json({ success: false, message: passwordValidation.message })
      }
      updateData.password = await bcrypt.hash(password, 10)
    }

    const student = await userRepository.updateUser(req.params.id, updateData)
    if (!student) {
      return res.status(404).json({ success: false, message: 'Student not found' })
    }

    const { Password, password: p, ...safeStudent } = student

    res.status(200).json({
      success: true,
      message: 'Student updated',
      data: safeStudent,
    })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
}

// ─────────────────────────────────────────────
// DELETE STUDENT
// ─────────────────────────────────────────────
exports.deleteStudent = async (req, res) => {
  try {
    const deleted = await userRepository.deleteUser(req.params.id)
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Student not found' })
    }

    const io = getIo()
    invalidateStatsCache()
    if (io) io.emit('data_changed', 'student')

    res.status(200).json({
      success: true,
      message: 'Student deleted',
    })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
}

// ─────────────────────────────────────────────
// GET ALL STAFF
// ─────────────────────────────────────────────
exports.getAllStaff = async (req, res) => {
  try {
    const { page, limit, search, department, departmentId, isActive } = req.query
    if (page !== undefined || limit !== undefined) {
      const pageNum = Number(page) || 1
      const limitNum = Number(limit) || 50
      const result = await userRepository.getAllUsers({
        role: ROLES.STAFF,
        search,
        department,
        departmentId,
        isActive,
        page: pageNum,
        limit: limitNum,
      })
      return res.status(200).json({
        success: true,
        count: result.users.length,
        total: result.totalCount,
        page: result.page,
        limit: result.limit,
        totalPages: result.totalPages,
        data: result.users,
      })
    }

    const staff = await userRepository.getAllUsers({
      role: ROLES.STAFF,
      search,
      department,
      departmentId,
      isActive,
    })
    res.status(200).json({ success: true, count: staff.length, data: staff })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
}

// ─────────────────────────────────────────────
// CREATE STUDENT
// ─────────────────────────────────────────────
exports.createStudent = async (req, res) => {
  try {
    const { name, email, password, phone, batch, regnum, department, yearId, year, semester } = req.body
    if (!name || !email || !password) {
      return res.status(400).json({ success: false, message: 'Required fields missing' })
    }

    const nameValidation = validateName(name)
    if (!nameValidation.valid) {
      return res.status(400).json({ success: false, message: nameValidation.message })
    }

    const trimmedRegnum = regnum && regnum.trim() ? regnum.trim().toUpperCase() : ''
    if (trimmedRegnum) {
      const regValidation = validateRegNum(trimmedRegnum, 'student')
      if (!regValidation.valid) {
        return res.status(400).json({ success: false, message: regValidation.message })
      }
    }

    const [emailExists, regnumExists] = await Promise.all([
      userRepository.findUserByEmail(email),
      trimmedRegnum ? userRepository.findUserByRegnum(trimmedRegnum) : Promise.resolve(null),
    ])

    if (emailExists) {
      return res.status(400).json({ success: false, message: 'Email already exists' })
    }
    if (regnumExists) {
      return res.status(400).json({ success: false, message: 'Registration number already in use' })
    }

    const passwordValidation = validatePassword(password)
    if (!passwordValidation.valid) {
      return res.status(400).json({ success: false, message: passwordValidation.message })
    }

    const hashedPassword = await bcrypt.hash(password, 10)
    const student = await userRepository.createUser({
      name,
      email,
      password: hashedPassword,
      phone,
      batch,
      regnum: regnum ? regnum.trim().toUpperCase() : '',
      department,
      yearId,
      year,
      semester,
      role: ROLES.STUDENT,
    })

    const { Password, password: p, ...data } = student

    const io = getIo()
    invalidateStatsCache()
    if (io) io.emit('data_changed', 'student')

    res.status(201).json({ success: true, message: 'Student created', data })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
}

// ─────────────────────────────────────────────
// ADMIN MATERIALS
// ─────────────────────────────────────────────
exports.getAllMaterials = async (req, res) => {
  try {
    const { page, limit, search, department, subject, semester, course } = req.query
    if (page !== undefined || limit !== undefined) {
      const pageNum = Number(page) || 1
      const limitNum = Number(limit) || 50
      const result = await materialRepository.getMaterials({
        page: pageNum,
        limit: limitNum,
        search,
        department,
        subject,
        semester,
        course,
      })
      return res.status(200).json({
        success: true,
        count: result.materials.length,
        total: result.totalCount,
        page: result.page,
        limit: result.limit,
        totalPages: result.totalPages,
        data: result.materials,
      })
    }
    const materials = await materialRepository.getMaterials({ search, department, subject, semester, course })
    res.status(200).json({ success: true, count: materials.length, data: materials })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
}

exports.createMaterial = async (req, res) => {
  try {
    const material = await materialRepository.createMaterial({
      ...req.body,
      uploadedBy: req.user._id,
    })

    const io = getIo()
    invalidateStatsCache()
    if (io) io.emit('data_changed', 'material')

    res.status(201).json({ success: true, data: material })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
}

exports.updateMaterial = async (req, res) => {
  try {
    const material = await materialRepository.updateMaterial(Number(req.params.id), req.body)

    const io = getIo()
    invalidateStatsCache()
    if (io) io.emit('data_changed', 'material')

    res.status(200).json({ success: true, data: material })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
}

exports.deleteMaterial = async (req, res) => {
  try {
    await materialRepository.deleteMaterial(Number(req.params.id))

    const io = getIo()
    invalidateStatsCache()
    if (io) io.emit('data_changed', 'material')

    res.status(200).json({ success: true, message: 'Material deleted' })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
}

// ─────────────────────────────────────────────
// ADMIN TESTS
// ─────────────────────────────────────────────
exports.getAllTests = async (req, res) => {
  try {
    const { page, limit, search, department } = req.query
    if (page !== undefined || limit !== undefined) {
      const pageNum = Number(page) || 1
      const limitNum = Number(limit) || 50
      const result = await testRepository.getTests({
        page: pageNum,
        limit: limitNum,
        search,
        department,
      })
      return res.status(200).json({
        success: true,
        count: result.tests.length,
        total: result.totalCount,
        page: result.page,
        limit: result.limit,
        totalPages: result.totalPages,
        data: result.tests,
      })
    }
    const tests = await testRepository.getTests({ department: req.query.department, search })
    res.status(200).json({ success: true, count: tests.length, data: tests })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
}

exports.createTest = async (req, res) => {
  try {
    const test = await testRepository.createTestWithQuestions({
      ...req.body,
      createdBy: req.user._id,
    })

    const io = getIo()
    invalidateStatsCache()
    if (io) io.emit('data_changed', 'test')

    res.status(201).json({ success: true, data: test })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
}

exports.updateTest = async (req, res) => {
  try {
    // For test updates, can update test header
    const pool = await getPool()
    const { title, subject, department, duration } = req.body
    await pool.request()
      .input('TestId', require('../config/db').sql.Int, Number(req.params.id))
      .input('Title', require('../config/db').sql.NVarChar(200), title)
      .input('Subject', require('../config/db').sql.NVarChar(100), subject)
      .input('Department', require('../config/db').sql.NVarChar(100), department || '')
      .input('Duration', require('../config/db').sql.Int, duration)
      .query(`
        UPDATE Tests 
        SET Title = COALESCE(@Title, Title),
            Subject = COALESCE(@Subject, Subject),
            Department = COALESCE(@Department, Department),
            Duration = COALESCE(@Duration, Duration),
            UpdatedAt = SYSUTCDATETIME()
        WHERE TestId = @TestId
      `)

    const test = await testRepository.getTestById(Number(req.params.id))

    const io = getIo()
    invalidateStatsCache()
    if (io) io.emit('data_changed', 'test')

    res.status(200).json({ success: true, data: test })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
}

exports.deleteTest = async (req, res) => {
  try {
    await testRepository.deleteTest(Number(req.params.id))

    const io = getIo()
    invalidateStatsCache()
    if (io) io.emit('data_changed', 'test')

    res.status(200).json({ success: true, message: 'Test deleted' })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
}

// ─────────────────────────────────────────────
// ADMIN TEST RESULTS
// ─────────────────────────────────────────────
exports.getAllResults = async (req, res) => {
  try {
    const { page, limit, search, department, testId, studentId } = req.query
    if (page !== undefined || limit !== undefined) {
      const pageNum = Number(page) || 1
      const limitNum = Number(limit) || 50
      const result = await submissionRepository.getAllResults({
        page: pageNum,
        limit: limitNum,
        search,
        department,
        testId,
        studentId,
      })
      return res.status(200).json({
        success: true,
        count: result.results.length,
        total: result.totalCount,
        page: result.page,
        limit: result.limit,
        totalPages: result.totalPages,
        data: result.results,
      })
    }
    const results = await submissionRepository.getAllResults({ department, search, testId, studentId })
    res.status(200).json({ success: true, count: results.length, data: results })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
}

exports.deleteResult = async (req, res) => {
  try {
    await submissionRepository.deleteResult(Number(req.params.id))

    const io = getIo()
    invalidateStatsCache()
    if (io) io.emit('data_changed', 'result')

    res.status(200).json({ success: true, message: 'Result deleted' })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
}

// ─────────────────────────────────────────────
// BULK STUDENT IMPORT (EXCEL)
// ─────────────────────────────────────────────

/**
 * Validates uploaded Excel file without inserting records
 */
exports.validateBulkStudents = async (req, res) => {
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({
        success: false,
        message: 'No file uploaded. Please upload a valid .xlsx, .xls, or .csv file.',
      })
    }

    const validationResult = await bulkStudentService.validateStudentExcelBuffer(req.file.buffer)

    res.status(200).json({
      success: true,
      data: validationResult,
    })
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message,
    })
  }
}

/**
 * Inserts bulk students from uploaded file or pre-validated list
 */
exports.uploadBulkStudents = async (req, res) => {
  try {
    let validStudents = []

    if (req.file && req.file.buffer) {
      const validation = await bulkStudentService.validateStudentExcelBuffer(req.file.buffer)
      const skipErrors = req.body.skipErrors === 'true' || req.body.skipErrors === true

      if (!validation.valid && !skipErrors) {
        return res.status(400).json({
          success: false,
          message: `File contains ${validation.errorCount} error(s). Please review errors or enable skip invalid rows.`,
          data: validation,
        })
      }

      validStudents = validation.validStudents
    } else if (Array.isArray(req.body.students)) {
      validStudents = req.body.students
    } else {
      return res.status(400).json({
        success: false,
        message: 'No file or valid student data provided',
      })
    }

    if (validStudents.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No valid students available to import',
      })
    }

    const result = await bulkStudentService.insertBulkStudents(validStudents)
    userRepository.invalidateUserCache()
    invalidateStatsCache()

    const io = getIo()
    invalidateStatsCache()
    if (io) io.emit('data_changed', 'student')

    res.status(201).json({
      success: true,
      message: `Successfully imported ${result.insertedCount} student(s) into database.`,
      count: result.insertedCount,
      data: result.students,
    })
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
    })
  }
}

/**
 * Downloads sample Excel template for bulk student upload
 */
exports.downloadStudentTemplate = (req, res) => {
  try {
    const buffer = bulkStudentService.generateSampleExcelTemplate()

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    )
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="students_bulk_upload_template.xlsx"'
    )
    res.send(buffer)
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to generate template',
    })
  }
}

/**
 * Validates uploaded Excel file for bulk staff import without saving
 */
exports.validateBulkStaff = async (req, res) => {
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({
        success: false,
        message: 'No file uploaded. Please upload a valid .xlsx, .xls, or .csv file.',
      })
    }

    const validationResult = await bulkStaffService.validateStaffExcelBuffer(req.file.buffer)

    res.status(200).json({
      success: true,
      data: validationResult,
    })
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message,
    })
  }
}

/**
 * Inserts bulk staff from uploaded file or pre-validated list
 */
exports.uploadBulkStaff = async (req, res) => {
  try {
    let validStaff = []

    if (req.file && req.file.buffer) {
      const validation = await bulkStaffService.validateStaffExcelBuffer(req.file.buffer)
      const skipErrors = req.body.skipErrors === 'true' || req.body.skipErrors === true

      if (!validation.valid && !skipErrors) {
        return res.status(400).json({
          success: false,
          message: `File contains ${validation.errorCount} error(s). Please review errors or enable skip invalid rows.`,
          data: validation,
        })
      }

      validStaff = validation.validStaff
    } else if (Array.isArray(req.body.staff)) {
      validStaff = req.body.staff
    } else {
      return res.status(400).json({
        success: false,
        message: 'No file or valid staff data provided',
      })
    }

    if (validStaff.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No valid staff available to import',
      })
    }

    const result = await bulkStaffService.insertBulkStaff(validStaff)
    userRepository.invalidateUserCache()
    invalidateStatsCache()

    const io = getIo()
    invalidateStatsCache()
    if (io) io.emit('data_changed', 'staff')

    res.status(201).json({
      success: true,
      message: `Successfully imported ${result.insertedCount} staff member(s) into database.`,
      count: result.insertedCount,
      data: result.staff,
    })
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
    })
  }
}

/**
 * Downloads sample Excel template for bulk staff upload
 */
exports.downloadStaffTemplate = (req, res) => {
  try {
    const buffer = bulkStaffService.generateSampleStaffExcelTemplate()

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    )
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="staff_bulk_upload_template.xlsx"'
    )
    res.send(buffer)
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to generate template',
    })
  }
}

// ─────────────────────────────────────────────
// BULK MATERIALS (MIGRATION)
// ─────────────────────────────────────────────

exports.downloadMaterialTemplate = (req, res) => {
  try {
    const buffer = bulkMaterialService.generateSampleMaterialExcelTemplate()
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    res.setHeader('Content-Disposition', 'attachment; filename="materials_bulk_upload_template.xlsx"')
    res.send(buffer)
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to generate materials template' })
  }
}

exports.validateBulkMaterials = async (req, res) => {
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({
        success: false,
        message: 'No file uploaded. Please upload a valid .xlsx, .xls, or .csv file.',
      })
    }
    const validationResult = await bulkMaterialService.validateMaterialExcelBuffer(req.file.buffer)
    res.status(200).json({ success: true, data: validationResult })
  } catch (error) {
    res.status(400).json({ success: false, message: error.message })
  }
}

exports.uploadBulkMaterials = async (req, res) => {
  try {
    let validMaterials = []
    if (req.file && req.file.buffer) {
      const validation = await bulkMaterialService.validateMaterialExcelBuffer(req.file.buffer)
      const skipErrors = req.body.skipErrors === 'true' || req.body.skipErrors === true

      if (!validation.valid && !skipErrors) {
        return res.status(400).json({
          success: false,
          message: `File contains ${validation.errorCount} error(s). Please review errors or check skip invalid rows.`,
          data: validation,
        })
      }
      validMaterials = validation.validMaterials
    } else if (Array.isArray(req.body.materials)) {
      validMaterials = req.body.materials
    } else {
      return res.status(400).json({ success: false, message: 'No materials data provided' })
    }

    if (validMaterials.length === 0) {
      return res.status(400).json({ success: false, message: 'No valid materials to import' })
    }

    const result = await bulkMaterialService.insertBulkMaterials(validMaterials)
    const io = getIo()
    invalidateStatsCache()
    if (io) io.emit('data_changed', 'material')

    res.status(201).json({
      success: true,
      message: `Successfully imported ${result.insertedCount} learning material(s).`,
      count: result.insertedCount,
      data: result.materials,
    })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
}

// ─────────────────────────────────────────────
// BULK TESTS (MIGRATION)
// ─────────────────────────────────────────────

exports.downloadTestTemplate = (req, res) => {
  try {
    const buffer = bulkTestService.generateSampleTestExcelTemplate()
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    res.setHeader('Content-Disposition', 'attachment; filename="tests_bulk_upload_template.xlsx"')
    res.send(buffer)
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to generate tests template' })
  }
}

exports.validateBulkTests = async (req, res) => {
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({
        success: false,
        message: 'No file uploaded. Please upload a valid .xlsx, .xls, or .csv file.',
      })
    }
    const validationResult = await bulkTestService.validateTestExcelBuffer(req.file.buffer)
    res.status(200).json({ success: true, data: validationResult })
  } catch (error) {
    res.status(400).json({ success: false, message: error.message })
  }
}

exports.uploadBulkTests = async (req, res) => {
  try {
    let validTests = []
    if (req.file && req.file.buffer) {
      const validation = await bulkTestService.validateTestExcelBuffer(req.file.buffer)
      const skipErrors = req.body.skipErrors === 'true' || req.body.skipErrors === true

      if (!validation.valid && !skipErrors) {
        return res.status(400).json({
          success: false,
          message: `File contains ${validation.errorCount} error(s). Please review errors or check skip invalid rows.`,
          data: validation,
        })
      }
      validTests = validation.validTests
    } else if (Array.isArray(req.body.tests)) {
      validTests = req.body.tests
    } else {
      return res.status(400).json({ success: false, message: 'No tests data provided' })
    }

    if (validTests.length === 0) {
      return res.status(400).json({ success: false, message: 'No valid tests to import' })
    }

    const result = await bulkTestService.insertBulkTests(validTests)
    const io = getIo()
    invalidateStatsCache()
    if (io) io.emit('data_changed', 'test')

    res.status(201).json({
      success: true,
      message: `Successfully imported ${result.insertedTestsCount} test(s) with ${result.insertedQuestionsCount} question(s).`,
      count: result.insertedTestsCount,
      questionsCount: result.insertedQuestionsCount,
      data: result.tests,
    })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
}

// ─────────────────────────────────────────────
// BULK RESULTS (MIGRATION)
// ─────────────────────────────────────────────

exports.downloadResultTemplate = (req, res) => {
  try {
    const buffer = bulkResultService.generateSampleResultExcelTemplate()
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    res.setHeader('Content-Disposition', 'attachment; filename="results_bulk_upload_template.xlsx"')
    res.send(buffer)
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to generate results template' })
  }
}

exports.validateBulkResults = async (req, res) => {
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({
        success: false,
        message: 'No file uploaded. Please upload a valid .xlsx, .xls, or .csv file.',
      })
    }
    const validationResult = await bulkResultService.validateResultExcelBuffer(req.file.buffer)
    res.status(200).json({ success: true, data: validationResult })
  } catch (error) {
    res.status(400).json({ success: false, message: error.message })
  }
}

exports.uploadBulkResults = async (req, res) => {
  try {
    let validResults = []
    if (req.file && req.file.buffer) {
      const validation = await bulkResultService.validateResultExcelBuffer(req.file.buffer)
      const skipErrors = req.body.skipErrors === 'true' || req.body.skipErrors === true

      if (!validation.valid && !skipErrors) {
        return res.status(400).json({
          success: false,
          message: `File contains ${validation.errorCount} error(s). Please review errors or check skip invalid rows.`,
          data: validation,
        })
      }
      validResults = validation.validResults
    } else if (Array.isArray(req.body.results)) {
      validResults = req.body.results
    } else {
      return res.status(400).json({ success: false, message: 'No results data provided' })
    }

    if (validResults.length === 0) {
      return res.status(400).json({ success: false, message: 'No valid results to import' })
    }

    const result = await bulkResultService.insertBulkResults(validResults)
    const io = getIo()
    invalidateStatsCache()
    if (io) io.emit('data_changed', 'result')

    res.status(201).json({
      success: true,
      message: `Successfully imported ${result.insertedCount} student test result(s).`,
      count: result.insertedCount,
      data: result.results,
    })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
}

// ─────────────────────────────────────────────
// SYSTEM & APPLICATION LOGS
// ─────────────────────────────────────────────
exports.getAdminLogs = async (req, res) => {
  try {
    const { type = 'all', page = 1, limit = 50, search = '', level = 'ALL' } = req.query
    const result = logger.getRecentLogs({ type, page, limit, search, level })
    const stats = logger.getStats()

    res.status(200).json({
      success: true,
      data: {
        logs: result.logs,
        total: result.total,
        page: result.page,
        totalPages: result.totalPages,
        limit: result.limit,
        stats,
      },
    })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
}

exports.clearAdminLogs = async (req, res) => {
  try {
    const { type = 'all' } = req.query
    const result = logger.clearLogs(type)
    logger.action('CLEAR_LOGS', `Admin cleared log files: type=${type}`)
    res.status(200).json(result)
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
}

exports.downloadAdminLogs = async (req, res) => {
  try {
    const { type = 'application' } = req.query
    const filePath = logger.getLogFilePath(type)

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, message: 'Log file not found' })
    }

    const dateStr = new Date().toISOString().slice(0, 10)
    res.download(filePath, `${type}-log-${dateStr}.log`)
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
}


