const { getPool } = require('../config/db')
const { MESSAGES } = require('../common')
const TTLCache = require('../utils/cache')

const CACHE_TTL_MS = 5 * 60 * 1000 // 5 minutes
const roleIndexCache = new TTLCache({ defaultTtlMs: CACHE_TTL_MS, maxEntries: 4 })

/**
 * Loads roles once and builds O(1) lookup structures (Set + Maps).
 */
async function loadRoleIndex(forceRefresh = false) {
  if (forceRefresh) {
    roleIndexCache.delete('roles_index')
  }

  return roleIndexCache.getOrLoad('roles_index', async () => {
    const pool = await getPool()
    const result = await pool.request().query(`
      SELECT id, roleName, createdAt, updatedAt
      FROM Roles
      ORDER BY id ASC
    `)

    const list = []
    const validKeySet = new Set()
    const byNameMap = new Map()
    const byIdMap = new Map()

    for (const row of result.recordset) {
      const roleKey = String(row.roleName).trim().toLowerCase()
      const item = {
        id: row.id,
        roleName: row.roleName,
        roleKey,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      }
      list.push(item)
      validKeySet.add(roleKey)
      byNameMap.set(roleKey, item)
      byIdMap.set(Number(row.id), item)
    }

    return {
      list,
      validKeys: Array.from(validKeySet),
      validKeySet,
      byNameMap,
      byIdMap,
    }
  })
}

async function getAllRoles(forceRefresh = false) {
  const index = await loadRoleIndex(forceRefresh)
  return index.list
}

async function getValidRoleKeys() {
  const index = await loadRoleIndex()
  return index.validKeys
}

async function isValidRole(role) {
  if (!role) return false
  const index = await loadRoleIndex()
  return index.validKeySet.has(String(role).trim().toLowerCase())
}

async function getRoleByName(roleName) {
  if (!roleName) return null
  const index = await loadRoleIndex()
  return index.byNameMap.get(String(roleName).trim().toLowerCase()) || null
}

async function getRoleById(id) {
  if (!id) return null
  const index = await loadRoleIndex()
  return index.byIdMap.get(Number(id)) || null
}

async function assertRoleExists(role) {
  const index = await loadRoleIndex()
  const normalized = role ? String(role).trim().toLowerCase() : ''
  if (!normalized || !index.validKeySet.has(normalized)) {
    throw new Error(
      `${MESSAGES.ROLE_NOT_FOUND_IN_DB}: '${role}'. Allowed in DB Roles table: [${index.validKeys.join(', ')}]`
    )
  }
}

module.exports = {
  getAllRoles,
  getValidRoleKeys,
  isValidRole,
  getRoleByName,
  getRoleById,
  assertRoleExists,
}
