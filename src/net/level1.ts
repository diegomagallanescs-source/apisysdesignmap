import { st, type Built, type Knob, type Layer, type LevelDef, type NetCfg, type Scenario, type Step } from '../data/types';
import { inCidr, n2ip, parseCidr } from './engine';

// ---------- the small network ----------
const A = { ip: '192.168.1.10', mac: '02:00:00:00:00:0A' };
const B = { ip: '192.168.1.20', mac: '02:00:00:00:00:0B' };
const R = { ip: '192.168.1.1', mac: '02:00:00:00:00:01', mac2: '02:00:00:00:00:02', wan: '203.0.113.7' };
const PRN = { ip: '192.168.2.50', mac: '02:00:00:00:00:50' };
const SRV = { ip: '198.51.100.20', name: 'api.example.com' };
const BCAST = 'ff:ff:ff:ff:ff:ff';
const MASK: Record<string, string> = { '24': '255.255.255.0', '29': '255.255.255.248', '16': '255.255.0.0' };

interface Opts {
  mask: string;
  gw: string;
  dup: string;
  dns: string;
  route: string;
}
const DEFAULTS: Opts = { mask: '24', gw: R.ip, dup: 'no', dns: '9.9.9.9', route: 'ok' };
const optsOf = (c: NetCfg): Opts => ({ ...DEFAULTS, ...c.opts });
const cfg = (): NetCfg => ({ nsg: {}, rt: {}, opts: { ...DEFAULTS } });

const KNOBS: Knob[] = [
  {
    key: 'mask',
    label: 'Computer A · subnet mask',
    options: [
      { value: '24', label: '/24 (correct)', kind: 'good' },
      { value: '29', label: '/29 (too small)', kind: 'bad' },
      { value: '16', label: '/16 (too large)', kind: 'bad' },
    ],
  },
  {
    key: 'gw',
    label: 'Computer A · default gateway',
    options: [
      { value: R.ip, label: '192.168.1.1 (correct)', kind: 'good' },
      { value: '192.168.1.254', label: '192.168.1.254 (nobody there)', kind: 'bad' },
    ],
  },
  {
    key: 'dup',
    label: 'IP address conflict',
    options: [
      { value: 'no', label: 'Unique addresses', kind: 'good' },
      { value: 'yes', label: 'B also set to 192.168.1.10', kind: 'bad' },
    ],
  },
  {
    key: 'dns',
    label: 'Computer A · DNS server',
    options: [
      { value: '9.9.9.9', label: '9.9.9.9 (correct)', kind: 'good' },
      { value: '192.168.1.99', label: '192.168.1.99 (wrong)', kind: 'bad' },
    ],
  },
  {
    key: 'route',
    label: 'Router · default route',
    options: [
      { value: 'ok', label: '0.0.0.0/0 → ISP', kind: 'good' },
      { value: 'missing', label: 'Missing', kind: 'bad' },
    ],
  },
];

const frame = (srcMac: string, dstMac: string, srcIp: string, dstIp: string, inner: string): Layer[] => [
  { name: 'Ethernet frame', note: `${srcMac} → ${dstMac}` },
  { name: 'IP packet', note: `${srcIp} → ${dstIp}` },
  { name: inner, note: '' },
];

/** The decision every host makes first: is the destination inside my own subnet? */
function sameSubnet(o: Opts, dst: string, what: string): { local: boolean; step: Step } {
  const c = parseCidr(`${A.ip}/${o.mask}`);
  const local = inCidr(dst, `${A.ip}/${o.mask}`);
  return {
    local,
    step: st('pcA', local ? 'Same subnet: deliver directly' : 'Different subnet: use the gateway', `${what} Computer A applies its subnet mask to its own address and to the destination. If the network parts are equal, the destination is on the local link. ${local ? 'They match, so A will look for the destination’s MAC address itself.' : 'They differ, so A hands the packet to its default gateway.'}`, {
      packet: local ? 'local' : 'not local → gateway',
      facts: [
        ['My address', `${A.ip} / ${o.mask}`],
        ['Subnet mask', MASK[o.mask]],
        ['My network', `${n2ip(c.base)} – ${n2ip(c.base + c.size - 1)}  (${c.size} addresses)`],
        ['Destination', dst],
        ['On my subnet?', local ? 'yes' : 'no'],
      ],
      zoom: 1.3,
      more: 'CIDR notation: /24 means the first 24 bits are the network and the last 8 bits identify the host, giving 256 addresses (254 usable). /29 leaves 3 host bits: 8 addresses. /16 leaves 16 bits: 65 536 addresses.',
      states: o.mask !== '24' ? { pcA: 'warn' } : undefined,
    }),
  };
}

const giveUp = (steps: Step[], title: string, what: string): Built => {
  steps.push(st('pcA', title, what, { tone: 'err', packet: '✗ failed', states: { pcA: 'block' } }));
  return { steps };
};

/** Get a frame to the default gateway: the gateway must be on-link and must answer ARP. */
function toGateway(steps: Step[], o: Opts): boolean {
  if (!inCidr(o.gw, `${A.ip}/${o.mask}`)) {
    giveUp(steps, 'The gateway is outside my subnet', `With a /${o.mask} mask, Computer A believes its network ends before ${o.gw}. A gateway must be directly reachable on the local link, so the operating system has no usable route and reports “network is unreachable” without sending anything.`);
    return false;
  }
  steps.push(
    st('sw', 'ARP: who has the gateway’s address?', `A knows the gateway’s IP (${o.gw}) but frames need a MAC address. It broadcasts an ARP request. The switch floods it to every port.`, {
      packet: `ARP: who has ${o.gw}?`,
      tone: 'async',
      layers: [{ name: 'Ethernet frame', note: `${A.mac} → ${BCAST} (broadcast)` }, { name: 'ARP request', note: `who has ${o.gw}? tell ${A.ip}` }],
    }),
  );
  if (o.gw !== R.ip) {
    steps.push(st('router', 'Nobody answers', `The router’s address is ${R.ip}, not ${o.gw}. No device owns ${o.gw}, so the ARP request goes unanswered.`, { tone: 'err', packet: 'no ARP reply' }));
    giveUp(steps, 'Destination host unreachable', 'Without the gateway’s MAC address no frame can be built. Everything outside the local subnet is unreachable. Devices on the same subnet still work, because they do not need the gateway.');
    return false;
  }
  steps.push(st('router', 'The router answers', `The router replies directly to A: “${R.ip} is at ${R.mac}”. A stores this in its ARP cache for a few minutes.`, { packet: `ARP reply: ${R.mac}`, tone: 'res', table: { title: 'ARP cache of Computer A', cols: ['IP address', 'MAC address'], rows: [{ cells: [R.ip, R.mac], mark: 'pick' }] } }));
  return true;
}

const conflict = (steps: Step[]) =>
  steps.push(
    st('pcB', 'Two devices claim the same address', `Computer B was configured by hand with ${A.ip}, the address Computer A already uses. Both answer ARP requests for it. Other devices store whichever answer arrived last, so traffic for ${A.ip} goes to A at one moment and to B at the next.`, {
      tone: 'err',
      packet: 'duplicate 192.168.1.10',
      states: { pcB: 'warn', pcA: 'warn' },
      table: { title: 'ARP answers for 192.168.1.10', cols: ['Claimed by', 'MAC address'], rows: [{ cells: ['Computer A', A.mac] }, { cells: ['Computer B', B.mac], mark: 'deny' }] },
      more: 'Most operating systems detect this with a probe when they configure the address and show an “IP address conflict” warning. DHCP prevents it by handing each address to one device at a time.',
    }),
  );

// ---------- scenario: two computers on one subnet ----------
function lan(c: NetCfg): Built {
  const o = optsOf(c);
  const steps: Step[] = [st('pcA', 'A wants to send data to B', `Computer A (${A.ip}) wants to send a file to Computer B (${B.ip}). It knows B’s IP address. It does not yet know how to physically reach it.`, { packet: `to ${B.ip}`, facts: [['Source', `${A.ip} · ${A.mac}`], ['Destination', `${B.ip} · MAC unknown`]] })];
  if (o.dup === 'yes') {
    conflict(steps);
    steps.push(st('sw', 'ARP for 192.168.1.20 goes unanswered', `Computer B no longer uses ${B.ip}; it was changed to ${A.ip}. Nobody answers the ARP request for ${B.ip}.`, { tone: 'err', packet: `ARP: who has ${B.ip}?` }));
    return giveUp(steps, 'Destination host unreachable', 'B cannot be reached at its old address, and A’s own connections become unreliable because replies meant for A are sometimes delivered to B.');
  }
  const s = sameSubnet(o, B.ip, '');
  steps.push(s.step);
  if (!s.local) {
    if (!toGateway(steps, o)) return { steps };
    steps.push(st('router', 'Works, but through the router', `A’s mask is too small, so it sent a local packet to the router. The router sees that ${B.ip} is on the same interface, forwards it back onto the LAN and may send A a redirect. Wasteful, and it breaks if the router is down.`, { tone: 'async', packet: 'hairpin' }));
    steps.push(st('pcB', 'Delivered the long way round', 'B receives the data. The wrong mask caused an unnecessary detour.', { tone: 'res', packet: '✓ delivered' }));
    return { steps };
  }
  steps.push(
    st('sw', 'ARP request: a broadcast', `A needs B’s MAC address. It sends an ARP request to the broadcast address. The switch learns that ${A.mac} is on port 1, then floods the frame to all other ports.`, {
      packet: `ARP: who has ${B.ip}?`,
      tone: 'async',
      zoom: 1.3,
      layers: [{ name: 'Ethernet frame', note: `${A.mac} → ${BCAST} (broadcast)` }, { name: 'ARP request', note: `who has ${B.ip}? tell ${A.ip}` }],
      table: { title: 'Switch MAC table', cols: ['Port', 'MAC address'], rows: [{ cells: ['1', A.mac], mark: 'pick' }] },
    }),
    st('pcB', 'ARP reply: a unicast', `Every device on the LAN received the request. Only B owns ${B.ip}, so only B answers, directly to A: “${B.ip} is at ${B.mac}”. The router received the broadcast too and ignored it.`, {
      packet: `ARP reply: ${B.mac}`,
      tone: 'res',
      more: 'IPv6 has no ARP and no broadcast. It uses Neighbor Discovery: ICMPv6 Neighbor Solicitation and Advertisement messages sent to multicast addresses. Same purpose, fewer devices disturbed.',
    }),
    st('pcA', 'Build the Ethernet frame', 'A caches B’s MAC and wraps the IP packet in an Ethernet frame. The IP header says where the data is finally going. The frame header says who gets it on this link. Here they are the same device.', {
      packet: 'frame → B',
      zoom: 1.5,
      layers: frame(A.mac, B.mac, A.ip, B.ip, 'TCP segment · port 445'),
      table: { title: 'ARP cache of Computer A', cols: ['IP address', 'MAC address'], rows: [{ cells: [B.ip, B.mac], mark: 'pick' }] },
    }),
    st('sw', 'The switch forwards by MAC', 'The switch reads only the destination MAC, finds it in its table and sends the frame out of port 2. No other port sees it. The switch never looks at the IP addresses inside.', {
      packet: 'port 1 → port 2',
      table: { title: 'Switch MAC table', cols: ['Port', 'MAC address'], rows: [{ cells: ['1', A.mac] }, { cells: ['2', B.mac], mark: 'pick' }, { cells: ['3', R.mac] }] },
    }),
    st('pcB', 'Delivered. No router involved', `B’s network card accepts the frame because the destination MAC is its own, and passes the IP packet up to the operating system. Devices on the same subnet talk directly. A router is only needed to leave the subnet.${o.gw !== R.ip ? ' Note that this worked even though A’s default gateway is wrong: local traffic never uses the gateway.' : ''}`, {
      packet: '✓ delivered',
      tone: 'res',
      states: { pcB: 'good' },
    }),
  );
  return { steps };
}

// ---------- scenario: a server on the internet ----------
function remote(c: NetCfg): Built {
  const o = optsOf(c);
  const steps: Step[] = [st('pcA', 'A opens https://api.example.com', 'The browser has a name, not an address. First it must ask its DNS server. Then it can open a TCP connection to port 443 of whatever address comes back.', { packet: `${SRV.name} → ?`, facts: [['DNS server', o.dns], ['Default gateway', o.gw]] })];
  if (o.dup === 'yes') conflict(steps);

  // DNS lookup
  if (inCidr(o.dns, `${A.ip}/${o.mask}`)) {
    steps.push(st('sw', 'DNS server looks local… and is not there', `${o.dns} is inside A’s subnet, so A sends an ARP request for it. No device has that address.`, { tone: 'err', packet: `ARP: who has ${o.dns}?` }));
    return giveUp(steps, 'Name cannot be resolved', `The browser reports that the site cannot be found. Nothing is wrong with routing: connecting directly to ${SRV.ip} would still work. A wrong DNS server makes “the internet” look broken while the network is fine.`);
  }
  if (!toGateway(steps, o)) return { steps };
  const routes = { title: 'Router routing table', cols: ['Destination', 'Next hop'], rows: [{ cells: ['192.168.1.0/24', 'connected · LAN'] }, { cells: ['192.168.2.0/24', 'connected · LAN 2'] }, ...(o.route === 'ok' ? [{ cells: ['0.0.0.0/0', 'ISP (default route)'], mark: 'pick' as const }] : [])] };
  if (o.route !== 'ok') {
    steps.push(st('router', 'The router has no route', `The DNS query for ${o.dns} reaches the router. It knows its two directly connected subnets, but the default route to the ISP is missing. With no matching route the packet is discarded and an ICMP “destination unreachable” is returned.`, { tone: 'err', packet: 'no route', table: routes, states: { router: 'block' } }));
    return giveUp(steps, 'Local works, internet does not', 'Computer B and the printer are still reachable because the router has connected routes for them. Everything else fails: a single missing route cuts off all remote networks.');
  }
  steps.push(
    st('dnsr', 'DNS lookup over UDP', `The query travels through the router to the resolver at ${o.dns}, UDP port 53. UDP is connectionless: one datagram out, one back, no handshake. The answer: ${SRV.name} is ${SRV.ip}.`, {
      packet: `${SRV.name} = ${SRV.ip}`,
      tone: 'res',
      facts: [['Transport', 'UDP, port 53'], ['Question', `${SRV.name}  A ?`], ['Answer', SRV.ip]],
    }),
  );

  const s = sameSubnet(o, SRV.ip, '');
  steps.push(s.step);
  steps.push(
    st('pcA', 'Frame for the router, packet for the server', `A builds a TCP SYN to ${SRV.ip} port 443. The IP header carries the server’s address. The Ethernet header carries the router’s MAC, because the router is the next device on this link. This split is the key idea of routing.`, {
      packet: `SYN → ${SRV.ip}:443`,
      zoom: 1.5,
      layers: frame(A.mac, R.mac, A.ip, SRV.ip, 'TCP SYN · port 51514 → 443'),
      more: 'Ports select the program. 443 is the HTTPS service on the server. 51514 is a temporary port A picked for this conversation, so replies can be matched to the right browser tab. TCP sets up a connection with a three-step handshake and retransmits lost data; UDP sends independent datagrams with no guarantees.',
    }),
    st('sw', 'Switch delivers the frame to the router', 'The switch forwards by destination MAC, as always. It does not know or care that the packet inside is addressed to another continent.', { packet: 'frame → router MAC' }),
    st('router', 'Route, translate, re-frame', `The router removes the Ethernet frame and looks up ${SRV.ip}. Only the default route matches. Because ${A.ip} is a private address that the internet cannot route back to, NAT replaces the source with the router’s public address and a new port, and records the mapping. Then the packet gets a new frame for the ISP link.`, {
      packet: `NAT: ${A.ip} → ${R.wan}`,
      zoom: 1.4,
      table: routes,
      facts: [['Before NAT', `${A.ip}:51514 → ${SRV.ip}:443`], ['After NAT', `${R.wan}:40001 → ${SRV.ip}:443`], ['New frame', 'router WAN MAC → ISP router MAC']],
      more: 'MAC addresses are valid on one link only. At every router the old frame is discarded and a new one is built. The IP addresses stay the same end to end, except where NAT deliberately rewrites them.',
    }),
    st('isp', 'Hop by hop across the internet', 'Each router on the way reads the destination IP, picks the next hop from its routing table, lowers the TTL by one and builds a fresh frame. None of them knows about A’s private address or MAC.', { packet: `${R.wan} → ${SRV.ip}` }),
    st('server', 'The server answers', `The server sees a connection from ${R.wan}:40001. It has a public address and a service listening on TCP 443, so it replies SYN-ACK and the handshake completes.`, { packet: 'SYN-ACK', tone: 'res', states: { server: 'good' }, facts: [['Server sees source', `${R.wan}:40001 (public)`], ['Never sees', `${A.ip} (private)`]] }),
    st('router', 'Reply: NAT in reverse', `The reply is addressed to ${R.wan}:40001. The router finds the matching entry and rewrites the destination back to ${A.ip}:51514. A packet from the internet without a matching entry is dropped: NAT lets you out, it does not let strangers in.`, {
      packet: `${R.wan}:40001 → ${A.ip}:51514`,
      tone: 'res',
      table: { title: 'NAT table', cols: ['Inside', 'Outside', 'Remote'], rows: [{ cells: [`${A.ip}:51514`, `${R.wan}:40001`, `${SRV.ip}:443`], mark: 'pick' }] },
    }),
  );
  if (o.dup === 'yes') {
    steps.push(st('pcB', 'Delivered to the wrong computer', `The router asks “who has ${A.ip}?” and this time B’s answer arrives last. The reply is framed for B’s MAC. B has no such connection and discards it.`, { tone: 'err', packet: 'reply → B ✗', states: { pcB: 'block' } }));
    return giveUp(steps, 'Connections hang at random', 'Sometimes the page loads, sometimes it stalls. Intermittent faults that come and go with the ARP cache are typical of a duplicate IP address.');
  }
  steps.push(st('pcA', 'Connection established', 'The router frames the reply for A’s MAC, the switch delivers it, and A’s TCP stack matches it to the waiting browser by port number.', { packet: '✓ connected', tone: 'res', states: { pcA: 'good' } }));
  return { steps };
}

// ---------- scenario: another subnet behind the same router ----------
function cross(c: NetCfg): Built {
  const o = optsOf(c);
  const steps: Step[] = [st('pcA', 'A prints a document', `The printer is at ${PRN.ip}, in a different subnet (192.168.2.0/24) attached to the same router.`, { packet: `to ${PRN.ip}:9100` })];
  if (o.dup === 'yes') conflict(steps);
  const s = sameSubnet(o, PRN.ip, '');
  steps.push(s.step);
  if (s.local) {
    steps.push(st('sw', 'ARP on the wrong network', `Because of the /16 mask, A thinks ${PRN.ip} is on its own link and broadcasts an ARP request for it. Broadcasts stay inside one subnet: the router does not pass them on, and the printer never hears the question.`, { tone: 'err', packet: `ARP: who has ${PRN.ip}?` }));
    return giveUp(steps, 'Destination host unreachable', 'A mask that is too large makes remote hosts look local. A never sends the packet to the router, so the router cannot help.');
  }
  if (!toGateway(steps, o)) return { steps };
  steps.push(
    st('pcA', 'Send it to the gateway', 'Same pattern as for an internet server: the packet is addressed to the printer, the frame to the router.', { packet: 'frame → router', layers: frame(A.mac, R.mac, A.ip, PRN.ip, 'TCP · port 9100'), zoom: 1.5 }),
    st('router', 'Routing between two local subnets', `The router has a connected route for 192.168.2.0/24 on its second interface. It finds the printer’s MAC with ARP on that side and builds a new frame. No NAT is needed: both subnets use private addresses that this router knows.`, {
      packet: '→ LAN 2',
      table: { title: 'Router routing table', cols: ['Destination', 'Next hop'], rows: [{ cells: ['192.168.1.0/24', 'connected · LAN'] }, { cells: ['192.168.2.0/24', 'connected · LAN 2'], mark: 'pick' }, { cells: ['0.0.0.0/0', 'ISP'] }] },
      layers: frame(R.mac2, PRN.mac, A.ip, PRN.ip, 'TCP · port 9100'),
    }),
    st('printer', 'Delivered across subnets', `The printer sees the original source IP ${A.ip} but the router’s MAC. For the reply it does its own subnet check, finds A is remote and uses its own gateway, 192.168.2.1. Subnets separate devices; a router (and any filter on it) decides what may cross.`, { packet: '✓ delivered', tone: 'res', states: { printer: 'good' } }),
  );
  return { steps };
}

const dyn = (id: string, name: string, blurb: string, build: (c: NetCfg) => Built): Scenario => ({ id, name, blurb, cfg, build, knobs: KNOBS, steps: build(cfg()).steps });

export const NET_LEVEL_1: LevelDef = {
  level: 1,
  name: 'Networking Fundamentals',
  question: 'How do devices find and reach each other?',
  intro:
    'A small network: two computers, a switch, a router with a DHCP service, a second subnet and the internet. Follow real frames and packets, then break a setting in the panel and watch what stops working.',
  topics: ['IPv4 addresses', 'Public vs private', 'Subnet mask and CIDR', 'DHCP', 'Default gateway', 'MAC addresses', 'ARP', 'Ethernet frames', 'Switching', 'Routing', 'NAT', 'DNS', 'Ports', 'TCP vs UDP'],
  explicitEdges: true,
  extraEdges: [
    ['pcA', 'sw'],
    ['pcB', 'sw'],
    ['sw', 'router'],
    ['router', 'printer'],
    ['router', 'isp'],
    ['isp', 'dnsr'],
    ['isp', 'server'],
  ],
  assocEdges: [['router', 'dhcp']],
  scenarios: [
    {
      id: 'dhcp',
      name: '1 · Joining the network (DHCP)',
      blurb: 'Computer A is plugged in. It has a MAC address from the factory and no IP address at all.',
      steps: [
        st('pcA', 'A new device with no address', 'Computer A has just connected. Its network card has a MAC address, which is enough to send frames on this link, but it has no IP address, no mask, no gateway and no DNS server.', { packet: '0.0.0.0', facts: [['MAC address', A.mac], ['IP address', 'none yet']] }),
        st('sw', 'Discover', 'A cannot ask a specific server, because it knows none. It broadcasts a DHCP Discover to everyone on the link: “is there a DHCP server?”', {
          packet: 'DHCP Discover',
          tone: 'async',
          layers: [{ name: 'Ethernet frame', note: `${A.mac} → ${BCAST}` }, { name: 'IP packet', note: '0.0.0.0 → 255.255.255.255' }, { name: 'UDP 68 → 67', note: 'DHCP Discover' }],
        }),
        st('dhcp', 'Offer', 'The DHCP service picks a free address from its pool and offers it, together with everything else A needs.', { packet: 'DHCP Offer: 192.168.1.10', tone: 'res', facts: [['Offered address', '192.168.1.10'], ['Subnet mask', '255.255.255.0'], ['Default gateway', '192.168.1.1'], ['DNS server', '9.9.9.9'], ['Lease', '24 hours']] }),
        st('pcA', 'Request', 'A accepts by broadcasting a Request for that address. It is a broadcast so that any other DHCP server that also made an offer knows it was not chosen.', { packet: 'DHCP Request: 192.168.1.10', tone: 'async' }),
        st('dhcp', 'Acknowledge', 'The server records the lease (this MAC has this IP until tomorrow) and confirms. Discover, Offer, Request, Acknowledge: “DORA”.', { packet: 'DHCP Ack', tone: 'res', table: { title: 'Lease table', cols: ['MAC address', 'IP address', 'Expires'], rows: [{ cells: [A.mac, '192.168.1.10', 'in 24 h'], mark: 'pick' }] } }),
        st('pcA', 'Configured', 'A now has a dynamic address. Halfway through the lease it will ask to renew it. The address can change if the lease expires while A is away.', {
          packet: '192.168.1.10 /24',
          tone: 'res',
          states: { pcA: 'good' },
          facts: [['IP address', '192.168.1.10'], ['Subnet mask', '255.255.255.0  (/24)'], ['Default gateway', '192.168.1.1'], ['DNS server', '9.9.9.9']],
          more: 'DHCP is one way among several. Static: an administrator types the settings in (servers, printers, routers). Reservation: DHCP always gives a known MAC the same address. Self-assigned: with no DHCP answer a host picks 169.254.x.x and can only reach neighbours. IPv6 usually uses SLAAC, where the host builds its own address from the prefix a router advertises.',
        }),
        st('router', 'Private inside, public outside', '192.168.1.10 is a private address: the ranges 10.0.0.0/8, 172.16.0.0/12 and 192.168.0.0/16 are free for anyone to use internally and are never routed on the internet. The router has the only public address, 203.0.113.7, given to it by the ISP. That is why NAT will be needed.', {
          packet: 'private ↔ public',
          facts: [['Private (inside)', '192.168.1.0/24'], ['Public (outside)', '203.0.113.7']],
        }),
      ],
    },
    dyn('lan', '2 · Two computers on the same subnet', 'Computer A sends data to Computer B. Watch the subnet check, ARP and the switch, and notice that the router is never used.', lan),
    dyn('remote', '3 · Reaching a server on the internet', 'Computer A connects to api.example.com: DNS, default gateway, routing, NAT and the way back.', remote),
    dyn('cross', '4 · Reaching a different local subnet', 'Computer A prints on a printer in 192.168.2.0/24. Same building, different subnet, so the router is required.', cross),
  ],
};
