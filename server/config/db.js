const sql = require('mssql/msnodesqlv8')

const database = process.env.DB_NAME || 'EGS_LMS_HUB'
const odbcDriver = process.env.DB_ODBC_DRIVER || 'ODBC Driver 18 for SQL Server'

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
let connectionString = process.env.DB_CONNECTION_STRING || ''

if (!connectionString) {
  connectionString = `Driver={${odbcDriver}};Server=${server};Database=${database};${encryptClause}TrustServerCertificate=${trustServerCertificate};`

  if (hasSqlCredentials()) {
    connectionString += `Uid=${process.env.DB_USER};Pwd=${process.env.DB_PASSWORD};`
  } else {
    // Local Windows development uses Windows Integrated Authentication (SSPI)
    connectionString += `Trusted_Connection=yes;`
  }
}

const config = {
  connectionString,
  requestTimeout: 60000,
  options: {
    requestTimeout: 60000,
  },
  pool: {
    max: 20,
    min: process.env.NODE_ENV === 'production' ? 2 : 0,
    idleTimeoutMillis: 60000,
  },
}

let pool = null

const connectDB = async () => {
  try {
    if (!pool) {
      if (
        process.platform !== 'win32' &&
        !process.env.DB_CONNECTION_STRING &&
        !hasSqlCredentials() &&
        process.env.DB_TRUSTED_CONNECTION !== 'true'
      ) {
        throw new Error(
          'SQL Server Authentication (DB_USER and DB_PASSWORD) or DB_CONNECTION_STRING is required on Linux. Windows Integrated Authentication is not supported in Linux containers without Kerberos.'
        )
      }

      pool = await sql.connect(config)
      console.log(`✅ Microsoft SQL Server Connected via msnodesqlv8: ${server} / Database: ${database}`)
    }
    return pool
  } catch (error) {
    console.error(`❌ SQL Server Connection Error: ${error.message}`)
    throw error
  }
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
