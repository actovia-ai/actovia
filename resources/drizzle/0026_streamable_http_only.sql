UPDATE "mcp_server"
SET "transportType" = 'streamable-http'
WHERE "transportType" = 'sse';
