'use strict';

function autoMigrateAtStartup(env = process.env) {
    const value = env.NOVA_DATABASE_AUTO_MIGRATE ?? 'true';
    if (value !== 'true' && value !== 'false')
        throw new Error('NOVA_DATABASE_AUTO_MIGRATE must be true or false.');
    // Local SQLite needs its schema created on first launch.
    return !env.DATABASE_URL || value === 'true';
}

// Read-only assessment of the credentials actually used for this connection.
// Return capability flags and Nova table names, not users, secrets or row data.
async function inspectDatabaseAccess(pool, expected) {
    const { rows: [role] } = await pool.query(`
        SELECT r.rolsuper AS "superuser", r.rolcreaterole AS "createRole",
            r.rolcreatedb AS "createDatabase", r.rolbypassrls AS "bypassRls",
            has_database_privilege(current_database(), 'CREATE') AS "createSchema",
            has_schema_privilege(current_schema(), 'CREATE') AS "createInSchema",
            has_schema_privilege(current_schema(), 'USAGE') AS "useSchema"
        FROM pg_roles r WHERE r.rolname = current_user`);
    const { rows } = await pool.query(`
        SELECT c.relname AS name, pg_has_role(c.relowner, 'MEMBER') AS "ownerMember",
            c.relrowsecurity AS rls,
            has_table_privilege(c.oid, 'SELECT') AS read,
            has_table_privilege(c.oid, 'INSERT') AS insert,
            has_table_privilege(c.oid, 'UPDATE') AS update,
            has_table_privilege(c.oid, 'DELETE') AS delete,
            has_table_privilege(c.oid, 'TRUNCATE') AS truncate
        FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
        WHERE s.nspname = current_schema() AND c.relkind IN ('r', 'p')
            AND c.relname::text = ANY($1::text[]) ORDER BY c.relname`, [expected]);
    const found = new Set(rows.map(row => row.name));
    const missingTables = expected.filter(name => !found.has(name));
    const missingDml = rows.flatMap(row => {
        const operations = ['read', 'insert', 'update', 'delete'].filter(op => row[op] !== true);
        return operations.length ? [{ table: row.name, operations }] : [];
    });
    const broadTables = rows.filter(row => row.ownerMember || row.truncate).map(row => row.name);
    const rlsTables = rows.filter(row => row.rls).map(row => row.name);
    const broadRole = !role || ['superuser', 'createRole', 'createDatabase', 'bypassRls', 'createSchema', 'createInSchema'].some(flag => role[flag] !== false);
    return {
        role, missingTables, missingDml, broadTables, rlsTables,
        leastPrivilegeReady: !broadRole && role.useSchema === true && !missingTables.length && !missingDml.length && !broadTables.length
    };
}
module.exports = { autoMigrateAtStartup, inspectDatabaseAccess };
