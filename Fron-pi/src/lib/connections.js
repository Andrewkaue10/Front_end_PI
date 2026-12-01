export function blocksConnectionRequest(connection) {
  return Boolean(connection && connection.status !== "CLOSED");
}
