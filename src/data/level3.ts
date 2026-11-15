import { st, type Layer, type LevelDef } from './types';

const eth = (note = 'src / dst MAC · rewritten at every hop'): Layer => ({ name: 'Ethernet frame', note });
const ip = (note: string): Layer => ({ name: 'IP packet', note });
const tcp = (note: string): Layer => ({ name: 'TCP segment', note });
const tls: Layer = { name: 'TLS record', note: 'encrypted + integrity-protected', enc: true };
const http: Layer = { name: 'HTTP/2 frame', note: 'GET /api/orders/42 · headers · token', enc: true };

const FULL: Layer[] = [eth(), ip('192.168.1.23 → 203.0.113.10 · TTL 64'), tcp('port 51514 → 443 · seq / ack'), tls, http];

export const LEVEL_3: LevelDef = {
  level: 3,
  name: 'Networking & Physical Infrastructure',
  question: 'Why do we need it?',
  intro:
    'Below HTTP there are sockets, packets, cables and machines. Follow the request as it becomes bytes on a wire, crosses routers, and lands on a CPU inside a rack. From this level on, components with a purple flask let you remove them and see what breaks.',
  topics: ['DNS resolution', 'TCP vs UDP', 'TCP handshake', 'TLS / HTTPS', 'HTTP/1.1, 2, 3', 'IP and MAC addresses', 'Ports', 'Routers and switches', 'NAT', 'Frames, packets, segments', 'Packet loss and retransmission', 'Data centers and racks', 'CPU, RAM, storage', 'VMs and containers'],
  extraEdges: [
    ['dns', 'dnstld'],
    ['dns', 'dnsauth'],
    ['isp', 'internet'],
    ['internet', 'cdn'],
    ['cdn', 'lb'],
    ['kestrel', 'middleware'],
    ['middleware', 'controller'],
    ['controller', 'service'],
    ['service', 'redis'],
    ['service', 'nosql'],
    ['service', 'queue'],
    ['queue', 'worker'],
    ['queue', 'worker2'],
    ['worker', 'sql'],
  ],
  scenarios: [
    {
      id: 'net',
      name: 'The full network journey of one request',
      blurb: 'GET /api/orders/42 from URL bar to CPU core and back: DNS, TCP, TLS, packets, NAT, routers, the rack, the VM and the container. Zoom in on the request marker to see how the data is wrapped.',
      steps: [
        st('client', 'A URL is only text', 'The browser splits https://shop.example.com/api/orders/42 into scheme (https, so port 443), host and path. To open a connection it needs an IP address. Browser cache and OS cache have no entry for this host.', { packet: 'shop.example.com → IP?' }),
        st('osstack', 'DNS query over UDP', 'The operating system sends the question to its configured resolver in a single UDP datagram to port 53. UDP has no handshake and no delivery guarantee: if no answer comes back, the client simply asks again.', {
          packet: 'DNS query · UDP 53',
          zoom: 1.5,
          layers: [eth('laptop MAC → router MAC'), ip('192.168.1.23 → 1.1.1.1'), { name: 'UDP datagram', note: 'port 51000 → 53 · no handshake' }, { name: 'DNS query', note: 'shop.example.com A? (plaintext)' }],
          more: 'Classic DNS is not encrypted, so the network can see which names you look up. DNS over HTTPS / TLS hides the question. Answers too large for one datagram are retried over TCP.',
        }),
        st('switch', 'A frame to the default gateway', 'The destination 1.1.1.1 is not on the local network, so the laptop wraps the IP packet in a frame addressed to the router’s MAC address (learned earlier with ARP). The switch or access point forwards frames by MAC only. It never looks at IP addresses.', {
          packet: 'frame → router MAC',
          more: 'MAC addresses are local: they identify the next device on this link. IP addresses are global: they identify the final source and destination.',
        }),
        st('router', 'Routing and NAT', 'The router removes the frame, reads the destination IP and picks the next hop. Because 192.168.1.23 is a private address, NAT rewrites the source to the public address 198.51.100.7 with a new port and remembers the mapping so the reply can find its way back. Then it builds a new frame for the ISP link.', {
          packet: 'NAT: 192.168.1.23 → 198.51.100.7',
          zoom: 1.5,
          layers: [eth('router MAC → ISP MAC (new frame)'), ip('198.51.100.7 → 1.1.1.1 · TTL 63'), { name: 'UDP datagram', note: 'port 40001 → 53 (rewritten)' }, { name: 'DNS query', note: 'unchanged' }],
        }),
        st('isp', 'Through the ISP', 'ISP routers forward the packet by longest matching prefix in their routing tables, built with BGP. Each router lowers the TTL by one; at zero the packet is discarded, which stops loops.', { packet: 'forward by destination IP' }),
        st('dns', 'Recursive resolver', 'The resolver has no cached answer, so it resolves the name on your behalf by walking the DNS hierarchy from the top.', { packet: 'cache miss → recurse' }),
        st('dnsroot', 'Root: who runs .com?', 'The resolver asks a root server. The root does not know the host, but it knows the servers responsible for .com and returns a referral.', { packet: '→ ask the .com servers' }),
        st('dnstld', 'TLD: who runs example.com?', 'The .com servers return the name servers that are authoritative for example.com.', { packet: '→ ask ns1.example-dns.net', jump: true }),
        st('dnsauth', 'Authoritative answer', 'The domain’s own DNS server returns the A record: 203.0.113.10 with a TTL of 300 seconds. This address belongs to the CDN edge, announced from many locations at once (anycast), so you reach a nearby one.', { packet: 'A 203.0.113.10 · TTL 300', tone: 'res', jump: true }),
        st('dns', 'Cache and reply', 'The resolver caches the answer for 300 seconds and replies to the laptop. For the next five minutes, everyone using this resolver gets the answer instantly.', {
          packet: '203.0.113.10',
          tone: 'res',
          jump: true,
          more: 'TTL is a real design trade-off. Low TTL: quick failover, more lookups. High TTL: fewer lookups, but a wrong or dead address lingers in caches you do not control.',
        }),
        st('client', 'IP known: choose a transport', 'Now the browser can connect to 203.0.113.10 port 443. HTTP/1.1 and HTTP/2 run on TCP. HTTP/3 runs on QUIC, which uses UDP. This walk-through uses TCP + TLS 1.3 + HTTP/2.', { packet: 'connect 203.0.113.10:443', jump: true }),
        st('osstack', 'TCP three-way handshake', 'TCP is connection-oriented. Client sends SYN, server answers SYN-ACK, client sends ACK. Both sides have now agreed on starting sequence numbers and can detect loss and reorder data. Cost: one network round trip before any data is sent.', {
          packet: 'SYN → SYN-ACK → ACK',
          zoom: 1.5,
          layers: [eth(), ip('192.168.1.23 → 203.0.113.10'), tcp('51514 → 443 · flags: SYN · seq = 1000')],
          more: 'Ports identify the program. 443 is the HTTPS service on the server; 51514 is a temporary port the OS picked for this conversation. Together with both IPs they make the connection unique.',
        }),
        st('cdn', 'TLS 1.3 handshake at the edge', 'On top of TCP, client and edge agree on encryption keys. ClientHello carries the server name and a key share. The server replies with its key share and certificate. The browser checks the certificate chain and the host name, and both sides compute the same session keys without ever sending them. One more round trip.', {
          packet: 'ClientHello ⇄ ServerHello + cert',
          tone: 'auth',
          jump: true,
          zoom: 1.5,
          more: 'Still visible to the network after this: IP addresses, ports, packet sizes, timing, and usually the host name (SNI). Hidden: the URL path, headers, cookies, tokens and bodies. TLS ends at the edge here; the edge opens its own connection to the origin, which should be encrypted too.',
        }),
        st('osstack', 'From HTTP request to packets', 'The browser encodes the request as a binary HTTP/2 frame. TLS encrypts it into records. TCP treats the result as a stream of bytes and cuts it into segments that fit the path (about 1 460 bytes each). Each segment gets an IP header, each packet an Ethernet frame. A request with a large token and cookies can need several packets; here, three.', {
          packet: '1 request → 3 packets',
          count: 3,
          jump: true,
          zoom: 1.6,
          layers: FULL,
          more: 'There is no one-to-one mapping between HTTP messages and packets. One request may span many packets, and one packet may carry pieces of several HTTP/2 streams.',
        }),
        st('internet', 'Each packet travels alone', 'Packets are forwarded independently. They can take different paths, arrive out of order or be dropped by a congested router. Routers read only the IP header to choose the next hop. They do not decrypt TLS, and could not: they do not have the keys. In this simulation, packet 2 is lost.', {
          packet: 'packet 2 dropped',
          count: 3,
          lost: 1,
          tone: 'err',
          jump: true,
          layers: FULL,
        }),
        st('cdn', 'Retransmit and reassemble', 'The edge receives packets 1 and 3 and keeps acknowledging the last byte of packet 1. The sender notices the gap and sends packet 2 again. TCP then delivers the bytes in order, TLS decrypts and verifies them, and HTTP/2 reads the complete request.', {
          packet: 'reassembled ✓',
          count: 3,
          tone: 'res',
          zoom: 1.5,
          more: 'While waiting for packet 2, TCP cannot hand over packet 3 even though it has arrived. Every HTTP/2 stream on that connection stalls (head-of-line blocking). QUIC, used by HTTP/3, tracks loss per stream, so only the affected stream waits.',
        }),
        st('lb', 'Into the data center', 'The edge forwards the request to the origin over a separate, already-open connection on Microsoft’s backbone. The regional load balancer selects a backend instance at private address 10.0.2.14 port 8080.', { packet: '→ 10.0.2.14:8080' }),
        st('apigw', 'API gateway', 'Routing and policies as in Level 2.', { packet: '/api/orders/* → orders-api' }),
        st('tor', 'Top-of-rack switch', 'Physically, the packet is now light in a fibre inside a building full of racks. Spine and aggregation switches carry it to the rack; the top-of-rack switch delivers the frame to one server’s network card.', { packet: 'frame → server NIC' }),
        st('nic', 'A physical server', 'The network card turns the signal back into a frame and verifies its checksum. This server is a flat metal box with CPUs, memory, SSDs and network cards, one of dozens in the rack.', { packet: 'frame received', zoom: 1.4 }),
        st('hypervisor', 'One machine, many virtual machines', 'The server does not run your app directly. A hypervisor divides the hardware into virtual machines for different customers. Its virtual switch finds the VM that owns 10.0.2.14 and delivers the packet to that VM’s virtual network card.', { packet: '→ VM 10.0.2.14', zoom: 1.4 }),
        st('kestrel', 'A container listening on port 8080', 'Inside the VM, a Linux kernel receives the packet and passes the reassembled bytes to the socket listening on port 8080. That socket belongs to Kestrel, running in a container. A container is an ordinary process with its own isolated view of files, network and process list; it shares the VM’s kernel and is not a small VM.', {
          packet: 'bytes → socket :8080',
          zoom: 1.45,
          more: 'Layers of sharing: one physical server → many VMs → many containers per VM → many requests per container.',
        }),
        st('cpu', 'A CPU core does the work', 'The request is finally executed as machine instructions on one core, with its objects in RAM. No GPU is involved. Typical backend work is parsing, branching, copying memory and waiting for I/O.', { packet: 'executing on core 7', jump: true, zoom: 1.4 }),
        st('service', 'Application code runs', 'Middleware, controller and service run as in Level 2. The service needs the order from the database.', { packet: 'await GetAsync(42)', jump: true, zoom: 1.45 }),
        st('sql', 'Another network hop, to the database', 'The query is itself a network conversation: TDS protocol over TLS over TCP to port 1433 on a different machine. The database finds the row in memory or reads the page from disk.', { packet: 'TDS over TLS · TCP 1433' }),
        st('cdn', 'The response heads back', 'The JSON response returns through gateway and load balancer to the edge. The edge encrypts it with the client’s session keys and sends it as TCP segments over the connection that is still open.', { packet: '200 OK → TLS → segments', tone: 'res', jump: true, count: 2 }),
        st('client', 'Reassembled and rendered', 'Router NAT maps the packets back to 192.168.1.23. The laptop’s TCP puts the bytes in order, TLS decrypts, HTTP/2 delivers the JSON. The connection stays open, so the next request skips DNS and both handshakes.', {
          packet: '200 OK',
          tone: 'res',
          jump: true,
          metrics: [
            { label: 'DNS', value: '≈ 25 ms' },
            { label: 'TCP + TLS handshakes', value: '≈ 40 ms' },
            { label: 'Request + response', value: '≈ 70 ms' },
            { label: 'Next request (reused)', value: '≈ 70 ms', tone: 'good' },
          ],
        }),
      ],
    },
    {
      id: 'http',
      name: 'HTTP/1.1 vs HTTP/2 vs HTTP/3 · TCP vs QUIC',
      blurb: 'Three generations of the same protocol, and why the newest one left TCP.',
      steps: [
        st('client', 'HTTP/1.1: one at a time', 'A text protocol. On one TCP connection, a response must finish before the next can start. To load a page quickly, browsers open about six connections per host, each with its own handshakes.', { packet: 'HTTP/1.1 · 6 connections', count: 6 }),
        st('osstack', 'TCP: reliable, ordered byte stream', 'TCP guarantees that bytes arrive complete and in order, and slows down when the network is congested. It lives in the OS kernel. UDP guarantees nothing: it only adds ports to IP. That makes UDP a base on which other protocols can build their own rules.', { packet: 'TCP vs UDP', zoom: 1.4 }),
        st('cdn', 'HTTP/2: many streams, one connection', 'Binary frames let many requests and responses share one TCP + TLS connection as independent streams, with compressed headers. One handshake, no six-connection workaround. But it is still TCP underneath.', { packet: 'HTTP/2 · 1 connection · N streams', jump: true }),
        st('internet', 'A lost packet stalls every HTTP/2 stream', 'TCP does not know about streams. When one packet is lost, it holds back everything behind it until the retransmission arrives, even data for unrelated requests.', { packet: 'TCP head-of-line blocking', count: 3, lost: 0, tone: 'err', jump: true }),
        st('cdn', 'HTTP/3: HTTP over QUIC over UDP', 'QUIC implements reliability, ordering and congestion control itself, per stream, on top of UDP. A lost packet delays only its own stream. Encryption (TLS 1.3) is built in, and transport and TLS setup are combined into one round trip. Connections are identified by an ID rather than by IP and port, so they survive a switch from Wi-Fi to mobile data.', {
          packet: 'HTTP/3 · QUIC · UDP 443',
          tone: 'res',
          jump: true,
          more: 'HTTP/3 is not always better. It uses more CPU per byte, and some networks block or throttle UDP, so clients fall back to HTTP/2. Edges usually speak HTTP/3 to browsers and HTTP/1.1 or HTTP/2 to the origin.',
          metrics: [
            { label: 'HTTP/2 new connection', value: '2 round trips' },
            { label: 'HTTP/3 new connection', value: '1 round trip', tone: 'good' },
            { label: 'HTTP/3 resumed', value: '0 round trips', tone: 'good' },
          ],
        }),
      ],
    },
    {
      id: 'hw',
      name: 'Inside the data center · rack → server → VM → container',
      blurb: 'A slow zoom into the machine that runs your code. Nothing moves; this is a tour.',
      steps: [
        st('tor', 'A rack', 'A cabinet about two metres tall with 20 to 40 servers, shared power feeds and a switch at the top. A large data center holds thousands of racks.', { packet: 'rack', zoom: 0.75 }),
        st('otherservers', 'Neighbours', 'The other servers in the rack run unrelated workloads. If this rack loses power or its switch, all of them disappear together. That is why you spread instances across racks and zones.', { packet: 'shared fate', jump: true, zoom: 1.2 }),
        st('nic', 'The server’s network cards', 'Usually two or more ports of 25 to 100 Gbit/s, connected to different switches for redundancy.', { packet: 'NIC', jump: true, zoom: 1.4 }),
        st('cpu', 'CPU', 'Two processors with dozens of cores each. A core executes one thread at a time; the operating system switches threads thousands of times per second.', { packet: 'CPU', jump: true, zoom: 1.5 }),
        st('ram', 'RAM', 'Hundreds of gigabytes. Everything that is running lives here. Access takes about 100 nanoseconds. Contents are lost on power-off.', { packet: 'RAM', zoom: 1.5, jump: true }),
        st('nvme', 'Storage', 'SSDs keep data across restarts. An access takes about 100 microseconds: fast for a disk, a thousand times slower than memory. This gap is the reason caches exist.', {
          packet: 'NVMe',
          zoom: 1.5,
          jump: true,
          metrics: [
            { label: 'RAM access', value: '≈ 100 ns' },
            { label: 'SSD read', value: '≈ 100 µs' },
            { label: 'Same-DC network round trip', value: '≈ 500 µs' },
            { label: 'Cross-continent round trip', value: '≈ 80 ms' },
          ],
        }),
        st('hypervisor', 'Hypervisor', 'Software (with CPU support) that presents each VM with its own virtual CPUs, memory, disks and network cards, and keeps VMs from seeing each other.', { packet: 'hypervisor', zoom: 1.4, jump: true }),
        st('vm2', 'Other VMs on the same host', 'Possibly other companies. You share the hardware but not the data.', { packet: 'other tenants', zoom: 1.4, jump: true }),
        st('kestrel', 'VM → container → your process', 'Your VM runs its own operating system. Inside it, a container runtime starts your app as an isolated process. Containers start in seconds and pack densely because they share the VM’s kernel; VMs give stronger isolation because each has its own.', { packet: 'your app', zoom: 1.1, jump: true }),
      ],
    },
  ],
};
