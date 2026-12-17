const { getPool, sql } = require('../config/db')
const TTLCache = require('../utils/cache')

const CACHE_TTL_MS = 5 * 60 * 1000 // 5 minutes
const deptCache = new TTLCache({ defaultTtlMs: CACHE_TTL_MS, maxEntries: 4 })

const formatDepartment = (row) => {
  if (!row) return null
  return {
    _id: row.DepartmentId,
    id: row.DepartmentId,
    DepartmentId: row.DepartmentId,
    departmentId: row.DepartmentId,
    name: row.DepartmentName,
    Name: row.DepartmentName,
    departmentName: row.DepartmentName,
    DepartmentName: row.DepartmentName,
    code: row.DepartmentCode,
    Code: row.DepartmentCode,
    departmentCode: row.DepartmentCode,
    DepartmentCode: row.DepartmentCode,
    prefixCode: row.PrefixCode,
    PrefixCode: row.PrefixCode,
    createdAt: row.CreatedAt,
    CreatedAt: row.CreatedAt,
    updatedAt: row.UpdatedAt,
    UpdatedAt: row.UpdatedAt,
  }
}

/**
 * Loads all departments once and indexes them in O(1) Maps (byId, byName, byCode).
 */
async function loadDepartmentIndex(forceRefresh = false) {
  if (forceRefresh) {
    deptCache.delete('departments_index')
  }

  return deptCache.getOrLoad('departments_index', async () => {
    const pool = await getPool()
    const result = await pool.request().query(`
      SELECT DepartmentId, DepartmentName, DepartmentCode, PrefixCode, CreatedAt, UpdatedAt
      FROM Departments
      ORDER BY DepartmentName ASC
    `)

    const list = []
    const byId = new Map()
    const byName = new Map()
    const byCode = new Map()

    for (const row of result.recordset) {
      const formatted = formatDepartment(row)
      list.push(formatted)
      byId.set(Number(row.DepartmentId), formatted)
      if (row.DepartmentName) {
        byName.set(row.DepartmentName.trim().toLowerCase(), formatted)
      }
      if (row.DepartmentCode) {
        byCode.set(row.DepartmentCode.trim().toUpperCase(), formatted)
      }
      if (row.PrefixCode) {
        byCode.set(row.PrefixCode.trim().toUpperCase(), formatted)
      }
    }

    return { list, byId, byName, byCode }
  })
}

exports.invalidateDepartmentCache = () => {
  deptCache.clear()
}

exports.getAllDepartments = async () => {
  const index = await loadDepartmentIndex()
  return index.list
}

exports.getDepartmentById = async (departmentId) => {
  if (!departmentId) return null
  const index = await loadDepartmentIndex()
  return index.byId.get(Number(departmentId)) || null
}

exports.getDepartmentByName = async (departmentName) => {
  if (!departmentName) return null
  const index = await loadDepartmentIndex()
  return index.byName.get(departmentName.trim().toLowerCase()) || null
}

exports.getDepartmentByCode = async (code) => {
  if (!code) return null
  const index = await loadDepartmentIndex()
  return index.byCode.get(code.trim().toUpperCase()) || null
}

/**
 * Generates the next sequential unique student ID for a given department.
 */
exports.generateStudentUniqueId = async (departmentId, customRequest = null) => {
  const dept = await exports.getDepartmentById(departmentId)
  if (!dept) {
    throw new Error(`Department with ID ${departmentId} does not exist`)
  }

  let request = customRequest
  if (!request) {
    const pool = await getPool()
    request = pool.request()
  }

  const prefix = (dept.PrefixCode || 'STU').trim().toUpperCase()

  const seqResult = await request
    .input('PrefixPattern', sql.VarChar(15), `${prefix}%`)
    .input('PrefixLen', sql.Int, prefix.length)
    .query(`
      SELECT MAX(CAST(SUBSTRING(StudentId, @PrefixLen + 1, 10) AS INT)) AS MaxSeq
      FROM Students
      WHERE StudentId LIKE @PrefixPattern
        AND ISNUMERIC(SUBSTRING(StudentId, @PrefixLen + 1, 10)) = 1
    `)

  const currentMax = seqResult.recordset[0]?.MaxSeq || 0
  const nextSeq = currentMax + 1
  const studentId = `${prefix}${String(nextSeq).padStart(3, '0')}`

  return {
    studentId,
    studentUniqueId: studentId,
    studentRefId: studentId,
    prefix,
    sequenceNumber: nextSeq,
    departmentName: dept.DepartmentName,
  }
}

exports.formatDepartment = formatDepartment
