const { getPool, sql } = require('../config/db')
const TTLCache = require('../utils/cache')

const CACHE_TTL_MS = 5 * 60 * 1000 // 5 minutes
const yearCache = new TTLCache({ defaultTtlMs: CACHE_TTL_MS, maxEntries: 4 })

const INITIAL_YEARS = [
  { number: 1, name: 'First Year', code: '1st Year' },
  { number: 2, name: 'Second Year', code: '2nd Year' },
  { number: 3, name: 'Third Year', code: '3rd Year' },
  { number: 4, name: 'Final Year', code: 'Final Year' },
]

const formatYear = (row) => {
  if (!row) return null
  return {
    id: row.YearId,
    yearId: row.YearId,
    YearId: row.YearId,
    name: row.YearName,
    yearName: row.YearName,
    YearName: row.YearName,
    code: row.YearCode,
    yearCode: row.YearCode,
    YearCode: row.YearCode,
    number: row.YearNumber,
    yearNumber: row.YearNumber,
    YearNumber: row.YearNumber,
    createdAt: row.CreatedAt,
    updatedAt: row.UpdatedAt,
  }
}

/**
 * Loads all Years once and builds O(1) lookup Maps (byId, byNumber, byAlias).
 */
async function loadYearIndex(forceRefresh = false) {
  if (forceRefresh) {
    yearCache.delete('years_index')
  }

  return yearCache.getOrLoad('years_index', async () => {
    const pool = await getPool()
    const result = await pool.request().query(`
      SELECT YearId, YearName, YearCode, YearNumber, CreatedAt, UpdatedAt
      FROM Years
      ORDER BY YearNumber ASC
    `)

    const list = []
    const byId = new Map()
    const byNumber = new Map()
    const byAlias = new Map()

    for (const row of result.recordset) {
      const formatted = formatYear(row)
      list.push(formatted)
      byId.set(Number(row.YearId), formatted)
      byNumber.set(Number(row.YearNumber), formatted)

      if (row.YearName) byAlias.set(row.YearName.trim().toLowerCase(), formatted)
      if (row.YearCode) byAlias.set(row.YearCode.trim().toLowerCase(), formatted)
    }

    // Precompute standard academic year aliases -> YearId in O(1)
    const aliasMappings = [
      [['1', '1st', '1st year', 'fy', 'first', 'first year'], 1],
      [['2', '2nd', '2nd year', 'sy', 'second', 'second year'], 2],
      [['3', '3rd', '3rd year', 'ty', 'third', 'third year'], 3],
      [['4', '4th', '4th year', 'ly', 'final', 'final year', 'last', 'last year'], 4],
    ]
    for (const [aliases, yrNum] of aliasMappings) {
      const yr = byNumber.get(yrNum)
      if (yr) {
        for (const alias of aliases) {
          byAlias.set(alias, yr)
        }
      }
    }

    return { list, byId, byNumber, byAlias }
  })
}

exports.invalidateYearCache = () => {
  yearCache.clear()
}

exports.getAllYears = async () => {
  const index = await loadYearIndex()
  return index.list
}

exports.getYearById = async (yearId) => {
  if (!yearId) return null
  const index = await loadYearIndex()
  return index.byId.get(Number(yearId)) || null
}

exports.getYearByNumber = async (yearNumber) => {
  if (yearNumber === undefined || yearNumber === null) return null
  const index = await loadYearIndex()
  return index.byNumber.get(Number(yearNumber)) || null
}

/**
 * O(1) resolver for yearId from ID, number, name, or common aliases.
 */
exports.resolveYearId = async (input) => {
  if (!input) return null
  const index = await loadYearIndex()

  if (typeof input === 'number' || (!isNaN(input) && Number.isInteger(Number(input)))) {
    const num = Number(input)
    const byId = index.byId.get(num)
    if (byId) return byId.yearId
    const byNum = index.byNumber.get(num)
    if (byNum) return byNum.yearId
  }

  const str = String(input).trim().toLowerCase()
  const exact = index.byAlias.get(str)
  if (exact) return exact.yearId

  if (str.includes('first')) return index.byNumber.get(1)?.yearId || null
  if (str.includes('second')) return index.byNumber.get(2)?.yearId || null
  if (str.includes('third')) return index.byNumber.get(3)?.yearId || null
  if (str.includes('final') || str.includes('last') || str.includes('fourth')) {
    return index.byNumber.get(4)?.yearId || null
  }

  // Fallback substring scan in memory (no extra DB query needed)
  for (const yr of index.list) {
    if (
      yr.yearName.toLowerCase().includes(str) ||
      yr.yearCode.toLowerCase().includes(str)
    ) {
      return yr.yearId
    }
  }

  return null
}

exports.seedDefaultYears = async () => {
  const pool = await getPool()
  for (const year of INITIAL_YEARS) {
    await pool.request()
      .input('name', sql.NVarChar(50), year.name)
      .input('code', sql.VarChar(20), year.code)
      .input('number', sql.Int, year.number)
      .query(`
        IF NOT EXISTS (SELECT 1 FROM Years WHERE YearNumber = @number)
        BEGIN
          INSERT INTO Years (YearName, YearCode, YearNumber)
          VALUES (@name, @code, @number);
        END
      `)
  }
  exports.invalidateYearCache()
}

exports.INITIAL_YEARS = INITIAL_YEARS
exports.formatYear = formatYear
