// Fly terminates incoming TLS. Tunnel HTTP and WebSocket upgrades to the
// fixed origin IP so a cached DNS answer cannot route back to this machine.
import net from 'node:net'
import tls from 'node:tls'

const host = process.env.BATTLE_ORIGIN_IP
if (net.isIP(host) !== 4) throw new Error('Missing origin IPv4 address')

net
  .createServer(client => {
    const upstream = tls.connect({ host, port: 443, servername: 'api.battle.yuuinih.com' })
    const close = () => {
      upstream.destroy()
      client.destroy()
    }
    const timer = setTimeout(close, 10000)
    upstream.once('secureConnect', () => {
      clearTimeout(timer)
      client.pipe(upstream).pipe(client)
    })
    for (const stream of [client, upstream]) {
      stream.on('error', close)
      stream.on('close', () => {
        clearTimeout(timer)
        close()
      })
    }
  })
  .listen(8102, '0.0.0.0')
