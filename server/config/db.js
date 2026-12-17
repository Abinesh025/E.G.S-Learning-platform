const sql = require('mssql/msnodesqlv8')

const database = process.env.DB_NAME || 'EGS_LMS_HUB'
const odbcDriver = process.env.DB_ODBC_DRIVER || 'ODBC Driver 18 for SQL Server'
const connectTimeoutSec = Math.max(3, Number(process.env.DB_CONNECT_TIMEOUT) || 10)

const hasSqlCredentials = () =>
  Boolean(
    process.env.DB_USER &&
      process.env.DB_PASSWORD &&
      process.env.DB_PASSWORD !== 'your_sql_password_here'
  )

const formatServerAddress = () => {
  const rawServer = process.env.DB_SERVER || '.\\SQLEXPRESS'
  const port = process.env.DB_PORT
  // Append port only when DB_SERVER does not already specify a port (,1433) or named instance (\SQLEXPRESS)
  if (port && !rawServer.includes(',') && !rawServer.includes('\\')) {
    return `${rawServer},${port}`
  }
  return rawServer
}

const formatEncryptOption = () => {
  if (process.env.DB_ENCRYPT === undefined || process.env.DB_ENCRYPT === '') {
    return ''
  }
  const normalized = String(process.env.DB_ENCRYPT).trim().toLowerCase()
  if (normalized === 'true' || normalized === 'yes') return 'Encrypt=yes;'
  if (normalized === 'false' || normalized === 'no') return 'Encrypt=no;'
  if (normalized === 'strict' || normalized === 'optional' || normalized === 'mandatory') {
    return `Encrypt=${normalized};`
  }
  return ''
}

const server = formatServerAddress()
const trustServerCertificate = process.env.DB_TRUST_SERVER_CERTIFICATE !== 'false' ? 'yes' : 'no'
const encryptClause = formatEncryptOption()

// Construct ODBC connection string for msnodesqlv8
// Note: msnodesqlv8 ignores mssql's conn_timeout option and reads Connect Timeout directly from the connection string
let connectionString = process.env.DB_CONNECTION_STRING || ''

if (!connectionString) {
  connectionString = `Driver={${odbcDriver}};Server=${server};Database=${database};Connect Timeout=${connectTimeoutSec};${encryptClause}TrustServerCertificate=${trustServerCertificate};`

  if (hasSqlCredentials()) {
    connectionString += `Uid=${process.env.DB_USER};Pwd=${process.env.DB_PASSWORD};`
  } else {
    // Local Windows development uses Windows Integrated Authentication (SSPI)
    connectionString += `Trusted_Connection=yes;`
  }
}

const config = {
  connectionString,
  connectionTimeout: connectTimeoutSec * 1000,
  requestTimeout: 60000,
  validateConnection: false,
  options: {
    requestTimeout: 60000,
  },
  pool: {
    max: 20,
    min: process.env.NODE_ENV === 'production' ? 2 : 0,
    idleTimeoutMillis: 60000,
    acquireTimeoutMillis: 15000,
  },
}

let pool = null
let connectPromise = null

const connectDB = async () => {
  if (pool) {
    return pool
  }

  // Coalesce concurrent startup/request connect calls into a single handshake
  if (connectPromise) {
    return connectPromise
  }

  connectPromise = (async () => {
    try {
      if (process.platform !== 'win32' && !process.env.DB_CONNECTION_STRING) {
        const lowerServer = server.toLowerCase()
        if (!process.env.DB_SERVER || lowerServer.startsWith('.\\') || lowerServer.startsWith('(local)')) {
          throw new Error(
            `DB_SERVER is currently '${server}', which only works on local Windows. In Render Dashboard -> Environment, set DB_SERVER to a reachable cloud/tunneled SQL Server hostname (and DB_PORT, DB_USER, DB_PASSWORD).`
          )
        }
        if (!hasSqlCredentials() && process.env.DB_TRUSTED_CONNECTION !== 'true') {
          throw new Error(
            'SQL Server Authentication (DB_USER and DB_PASSWORD) or DB_CONNECTION_STRING is required on Linux. Windows Integrated Authentication is not supported in Linux containers without Kerberos.'
          )
        }
      }

      const timeoutMs = (connectTimeoutSec + 3) * 1000
      let timeoutHandle
      const timeoutPromise = new Promise((_, reject) => {
        timeoutHandle = setTimeout(() => {
          reject(
            new Error(
              `SQL Server connection timeout after ${connectTimeoutSec + 3}s while connecting to ${server}. Check DB_SERVER, port 1433 firewall rules, and SQL Server TCP/IP configuration.`
            )
          )
        }, timeoutMs)
      })

      try {
        pool = await Promise.race([sql.connect(config), timeoutPromise])
      } finally {
        clearTimeout(timeoutHandle)
      }

      console.log(`✅ Microsoft SQL Server Connected via msnodesqlv8: ${server} / Database: ${database}`)
      return pool
    } catch (error) {
      pool = null
      console.error(`❌ SQL Server Connection Error: ${error.message}`)
      throw error
    } finally {
      connectPromise = null
    }
  })()

  return connectPromise
}

const getPool = async () => {
  if (!pool) {
    return await connectDB()
  }
  return pool
}

const closeDB = async () => {
  try {
    if (pool) {
      await pool.close()
      pool = null
      console.log('🔌 SQL Server connection pool closed')
    }
  } catch (error) {
    console.error(`Error closing SQL connection: ${error.message}`)
  }
}

module.exports = connectDB
module.exports.connectDB = connectDB
module.exports.getPool = getPool
module.exports.closeDB = closeDB
module.exports.sql = sql
