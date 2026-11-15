import { st, type Hop, type NetCfg, type NsgRule, type Step, type StepTable } from '../data/types';

// ---------- IPv4 helpers ----------
export const ip2n = (ip: string) => ip.split('.').reduce((a, b) => a * 256 + Number(b), 0);
export const n2ip = (n: number) => [24, 16, 8, 0].map((s) => Math.floor(n / 2 ** s) % 256).join('.');
const VALID = /^\d{1,3}(\.\d{1,3}){3}(\/\d{1,2})?$/;

export function parseCidr(cidr: string) {
  const [addr, l = '32'] = cidr.split('/');
  const len = Number(l);
  const size = 2 ** (32 - len);
  const base = Math.floor(ip2n(addr) / size) * size;
  return { base, len, size };
}
export function inCidr(ip: string, cidr: string) {
  if (!VALID.test(ip) || !VALID.test(cidr)) return false;
  const c = parseCidr(cidr);
  const n = ip2n(ip);
  return n >= c.base && n < c.base + c.size;
}
export const isPrivate = (ip: string) => ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16'].some((c) => inCidr(ip, c));

// ---------- Topology model ----------
export interface VNet {
  id: string;
  name: string;
  space: string[];
  /** map node where routing decisions for this VNet are shown */
  fabric?: string;
}
export interface Subnet {
  id: string;
  vnet: string;
  name: string;
  cidr: string;
  nsg?: string;
  rt?: string;
  nat?: { node: string; ip: string };
}
export interface Host {
  id: string;
  name: string;
  ip: string;
  subnet: string;
  /** node id of the network interface; also the key of a NIC-level NSG */
  nic?: string;
  pip?: { ip: string; node: string };
  ports: number[];
  /** a firewall / network virtual appliance that forwards traffic and applies its own rules */
  fw?: boolean;
}
export interface External {
  ip: string;
  node: string;
  name: string;
  ports: number[];
  refuse?: string;
}
export interface Topo {
  vnets: VNet[];
  subnets: Subnet[];
  hosts: Host[];
  peerings: { a: string; b: string; node: string }[];
  externals: External[];
  internet: string;
}
export interface Flow {
  /** host id, or 'internet' */
  from: string;
  fromIp?: string;
  fromNode?: string;
  to: string;
  proto: 'TCP' | 'UDP';
  port: number;
  sport?: number;
  label?: string;
  /** shorter run: skip NIC steps without rules and the reply step */
  brief?: boolean;
}
export interface Result {
  steps: Step[];
  ok: boolean;
}

// ---------- Rule matching ----------
export function matchAddr(spec: string, ip: string, vnetScope: string[]) {
  const s = spec.trim();
  if (s === '*' || /^any$/i.test(s)) return true;
  if (/^virtualnetwork$/i.test(s)) return vnetScope.some((c) => inCidr(ip, c));
  if (/^internet$/i.test(s)) return !isPrivate(ip) && ip !== '168.63.129.16';
  if (/^azureloadbalancer$/i.test(s)) return ip === '168.63.129.16';
  return VALID.test(s) && inCidr(ip, s.includes('/') ? s : `${s}/32`);
}
export function matchPort(spec: string, port: number) {
  const s = spec.trim();
  if (s === '*' || /^any$/i.test(s)) return true;
  return s.split(',').some((part) => {
    const [a, b] = part.split('-').map((x) => Number(x.trim()));
    return b === undefined ? a === port : port >= a && port <= b;
  });
}
const matchProto = (spec: string, proto: string) => spec === 'Any' || spec === proto;

const def = (priority: number, name: string, dir: 'In' | 'Out', src: string, dst: string, action: 'Allow' | 'Deny'): NsgRule => ({
  id: `default-${dir}-${priority}`,
  name,
  priority,
  dir,
  src,
  dst,
  proto: 'Any',
  port: '*',
  action,
});
/** The rules Azure adds to every NSG. They cannot be deleted, only overridden by lower numbers. */
export const DEFAULT_RULES: NsgRule[] = [
  def(65000, 'AllowVnetInBound', 'In', 'VirtualNetwork', 'VirtualNetwork', 'Allow'),
  def(65001, 'AllowAzureLoadBalancerInBound', 'In', 'AzureLoadBalancer', '*', 'Allow'),
  def(65500, 'DenyAllInBound', 'In', '*', '*', 'Deny'),
  def(65000, 'AllowVnetOutBound', 'Out', 'VirtualNetwork', 'VirtualNetwork', 'Allow'),
  def(65001, 'AllowInternetOutBound', 'Out', '*', 'Internet', 'Allow'),
  def(65500, 'DenyAllOutBound', 'Out', '*', '*', 'Deny'),
];

interface Pkt {
  src: string;
  dst: string;
  proto: 'TCP' | 'UDP';
  port: number;
}

/** First rule (lowest priority number) that matches decides. */
function evaluate(rules: NsgRule[], p: Pkt, scope: string[], title: string) {
  const sorted = [...rules].sort((a, b) => a.priority - b.priority);
  const hit = sorted.find((r) => matchAddr(r.src, p.src, scope) && matchAddr(r.dst, p.dst, scope) && matchProto(r.proto, p.proto) && matchPort(r.port, p.port))!;
  const at = sorted.indexOf(hit);
  const table: StepTable = {
    title,
    cols: ['Pri', 'Rule', 'Source → Destination', 'Port', 'Act'],
    rows: sorted.map((r, i) => ({
      cells: [String(r.priority), r.name, `${r.src} → ${r.dst}`, `${r.proto === 'Any' ? '' : r.proto + ' '}${r.port}`, r.action],
      mark: i === at ? (r.action === 'Allow' ? 'allow' : 'deny') : undefined,
      dim: i > at,
    })),
    note: 'Evaluated top to bottom. The first match decides; rules below it are never reached.',
  };
  return { hit, table };
}

// ---------- Routing ----------
export interface RouteEntry {
  src: 'Default' | 'User';
  prefix: string;
  hop: Hop;
  ip?: string;
  via?: string;
}

export function effectiveRoutes(topo: Topo, cfg: NetCfg, sub: Subnet): RouteEntry[] {
  const vnet = topo.vnets.find((v) => v.id === sub.vnet)!;
  const rows: RouteEntry[] = vnet.space.map((prefix) => ({ src: 'Default', prefix, hop: 'VnetLocal' }));
  for (const p of topo.peerings) {
    const other = p.a === vnet.id ? p.b : p.b === vnet.id ? p.a : undefined;
    if (!other) continue;
    for (const prefix of topo.vnets.find((v) => v.id === other)!.space) rows.push({ src: 'Default', prefix, hop: 'VNetPeering', via: p.node });
  }
  rows.push({ src: 'Default', prefix: '0.0.0.0/0', hop: 'Internet' });
  for (const prefix of ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16']) rows.push({ src: 'Default', prefix, hop: 'None' });
  for (const r of (sub.rt && cfg.rt[sub.rt]) || []) if (VALID.test(r.prefix) && r.prefix.includes('/')) rows.push({ src: 'User', prefix: r.prefix, hop: r.hop, ip: r.ip });
  return rows;
}

/** Longest prefix wins. On a tie a user-defined route beats a default (system) route. */
export function pickRoute(rows: RouteEntry[], dst: string) {
  return rows
    .filter((r) => inCidr(dst, r.prefix))
    .sort((a, b) => parseCidr(b.prefix).len - parseCidr(a.prefix).len || (a.src === 'User' ? -1 : 1))[0];
}

const TIMEOUT =
  'The packet is dropped silently. Nothing is sent back, so the sender retransmits a few times and then reports a connection timeout. A timeout usually points at a filter or a routing problem.';
const REFUSED =
  'The destination answers at once with a TCP reset: “connection refused”. That means the network path works and the problem is at the destination itself.';

// ---------- The simulation ----------
export function simulate(topo: Topo, cfg: NetCfg, flow: Flow): Result {
  const steps: Step[] = [];
  const sport = flow.sport ?? 49152;
  const tag = `${flow.proto} ${flow.port}`;
  const subnetOf = (ip: string) => topo.subnets.find((s) => inCidr(ip, s.cidr));
  const subnet = (id: string) => topo.subnets.find((s) => s.id === id)!;
  const vnet = (id: string) => topo.vnets.find((v) => v.id === id)!;
  /** What the VirtualNetwork service tag means for one subnet: its VNet, peered VNets, and prefixes of its user-defined routes. */
  const scopeOf = (s: Subnet) => [
    ...vnet(s.vnet).space,
    ...topo.peerings.flatMap((p) => (p.a === s.vnet ? vnet(p.b).space : p.b === s.vnet ? vnet(p.a).space : [])),
    ...((s.rt && cfg.rt[s.rt]) || []).map((r) => r.prefix),
  ];
  let origin = flow.fromNode ?? topo.internet;
  let last = origin;
  const push = (s: Step) => {
    steps.push(s);
    last = s.node;
  };

  const fail = (node: string, title: string, what: string, x: Partial<Step> = {}, symptom = TIMEOUT): Result => {
    push(st(node, title, what, { tone: 'err', packet: `✗ ${tag}`, states: { [node]: 'block' }, ...x }));
    push(st(origin, 'What the sender sees', symptom, { tone: 'err', packet: symptom === REFUSED ? 'connection refused' : 'timeout' }));
    return { steps, ok: false };
  };

  /** Evaluate one NSG. Returns false (after recording the failure) if it denies. */
  const gate = (id: string, dir: 'In' | 'Out', p: Pkt, scope: string[], where: string): boolean => {
    const mine = (cfg.nsg[id] ?? []).filter((r) => r.dir === dir);
    const { hit, table } = evaluate([...mine, ...DEFAULT_RULES.filter((r) => r.dir === dir)], p, scope, `${where} · ${dir === 'In' ? 'inbound' : 'outbound'} security rules`);
    const allow = hit.action === 'Allow';
    const other = dir === 'Out' ? p.dst : p.src;
    const inVnets = topo.vnets.some((v) => v.space.some((c) => inCidr(other, c)));
    const note =
      hit.priority === 65500 && dir === 'Out' && isPrivate(p.dst)
        ? ` ${p.dst} is a private address outside the VirtualNetwork tag (this VNet and its peers), and it is not an internet address, so no default allow rule covers it. It could not be delivered anyway: no route leads there.`
        : hit.priority === 65000 && allow && !inVnets
          ? ' The VirtualNetwork tag also includes the prefixes of user-defined routes on the subnet. With a 0.0.0.0/0 route it matches every address, a well-known Azure subtlety.'
          : '';
    const why = `Azure compares the packet (${p.src} → ${p.dst}, ${tag}) with the ${dir === 'In' ? 'inbound' : 'outbound'} rules in priority order. Rule ${hit.priority} “${hit.name}” is the first that matches, so the packet is ${allow ? 'allowed' : 'denied'}.${note}`;
    push(
      st(id, `${where}: ${allow ? 'allowed' : 'DENIED'}`, allow ? why : `${why} The packet stops here, at the security boundary. It never reaches the destination.`, {
        table,
        hit: hit.id,
        tone: allow ? 'auth' : 'err',
        packet: `${allow ? 'ALLOW' : 'DENY'} · rule ${hit.priority}`,
        states: { [id]: allow ? 'allow' : 'block' },
        more: 'An NSG is a stateful packet filter enforced by the Azure host next to the VM. It is not a device on the path and it does not route. It only answers “may this flow pass?”. The VirtualNetwork tag covers this VNet, directly peered VNets and prefixes of the subnet’s user-defined routes.',
      }),
    );
    if (!allow) push(st(origin, 'What the sender sees', TIMEOUT, { tone: 'err', packet: 'timeout' }));
    return allow;
  };

  /** NIC step: shows the IP configuration and applies a NIC-level NSG if one has rules. */
  const nic = (h: Host, dir: 'In' | 'Out', p: Pkt, scope: string[]): boolean => {
    if (!h.nic) return true;
    const sub = subnet(h.subnet);
    const facts: [string, string][] = [
      ['Private IP', `${h.ip} (from ${sub.cidr})`],
      ['Public IP', h.pip ? `${h.pip.ip} (separate resource)` : 'none'],
      ['NIC-level NSG', (cfg.nsg[h.nic] ?? []).length ? 'associated' : 'none'],
    ];
    if (!(cfg.nsg[h.nic] ?? []).length) {
      if (flow.brief) return true;
      push(
        st(h.nic, `Network interface of ${h.name}`, `The VM’s address is a property of this network interface, not of the operating system. No NSG is associated with the NIC, so nothing is filtered at this scope. ${dir === 'Out' ? 'Next: the NSG on the subnet.' : 'The packet is handed to the VM.'}`, {
          facts,
          packet: tag,
        }),
      );
      return true;
    }
    return gate(h.nic, dir, p, scope, `NIC NSG (${h.name})`);
  };

  const accept = (node: string, name: string, viaFw: boolean): Result => {
    push(st(node, `${name} accepts the connection`, `A service is listening on ${tag}, so the handshake completes and data can flow.`, { tone: 'res', packet: `✓ ${tag}`, states: { [node]: 'good' } }));
    if (flow.brief) return { steps, ok: true };
    push(
      st(origin, 'The reply needs no rule of its own', `NSGs are stateful: when the first packet was allowed, Azure recorded the flow. Reply packets of that flow are let through automatically, even if no rule would allow them as a new connection.${viaFw ? ' Simplified: this simulation assumes the reply takes the same path back through the firewall. In Azure that requires a matching route on the destination subnet, otherwise the firewall sees only half the conversation and drops it.' : ''}`, {
        tone: 'res',
        packet: `✓ reply`,
      }),
    );
    return { steps, ok: true };
  };

  /** Final leg: destination subnet NSG, NIC NSG, then the listening service. */
  const deliver = (dst: string, srcIp: string, fromVnet: string | null, viaFw = false): Result => {
    const dsub = subnetOf(dst);
    const dh = topo.hosts.find((h) => h.ip === dst);
    if (!dsub || !dh) return fail(last, 'Nobody has this address', `No network interface has the address ${dst}. Azure has nowhere to deliver the packet and drops it.`);
    const dv = vnet(dsub.vnet);
    if (fromVnet !== dv.id && dv.fabric) push(st(dv.fabric, `Arrives in ${dv.name}`, `${dv.name} delivers the packet toward the ${dsub.name} subnet. Before the VM sees it, the destination’s security rules are checked.`, { packet: tag }));
    const p: Pkt = { src: srcIp, dst, proto: flow.proto, port: flow.port };
    const scope = scopeOf(dsub);
    if (dsub.nsg && !gate(dsub.nsg, 'In', p, scope, `Subnet NSG (${dsub.name})`)) return { steps, ok: false };
    if (!nic(dh, 'In', p, scope)) return { steps, ok: false };
    if (!dh.ports.includes(flow.port)) {
      push(st(dh.id, 'Nothing is listening on that port', `The packet reached ${dh.name}, but no service listens on ${tag}. The operating system replies with a reset.`, { tone: 'err', packet: `RST`, states: { [dh.id]: 'warn' } }));
      push(st(origin, 'What the sender sees', REFUSED, { tone: 'err', packet: 'connection refused' }));
      return { steps, ok: false };
    }
    return accept(dh.id, dh.name, viaFw);
  };

  const toExternal = (pub: string): Result => {
    push(st(topo.internet, 'Across the internet', `The packet travels over the public internet with source address ${pub}. The private address never leaves Azure.`, { packet: `${pub} → ${flow.to}` }));
    const ext = topo.externals.find((e) => e.ip === flow.to);
    if (!ext) return accept(topo.internet, flow.to, false);
    if (!ext.ports.includes(flow.port)) {
      push(st(ext.node, `${ext.name} rejects the connection`, ext.refuse ?? `${ext.name} does not accept ${tag} from this address.`, { tone: 'err', packet: 'refused', states: { [ext.node]: 'block' } }));
      push(st(origin, 'What the sender sees', REFUSED, { tone: 'err', packet: 'connection refused' }));
      return { steps, ok: false };
    }
    push(st(ext.node, `${ext.name} answers`, `The server sees a connection from ${pub}. It replies to that address and port.`, { tone: 'res', packet: `✓ ${tag}`, states: { [ext.node]: 'good' } }));
    push(
      st(origin, 'Reply translated back', `The reply arrives at ${pub}, the translation entry maps it back to the private address and source port. A packet from the internet that does not belong to an existing outbound flow has no entry and is dropped: outbound connectivity does not make a workload reachable from outside.`, {
        tone: 'res',
        packet: '✓ reply',
      }),
    );
    return { steps, ok: true };
  };

  // ----- from the internet to a public IP -----
  if (flow.from === 'internet') {
    const srcIp = flow.fromIp ?? '203.0.113.7';
    push(st(origin, flow.label ?? 'A client on the internet', `A machine outside Azure (${srcIp}) tries to open ${tag} to ${flow.to}.`, { packet: `${flow.proto} → ${flow.to}:${flow.port}`, facts: [['Source', `${srcIp} : ${sport}`], ['Destination', `${flow.to} : ${flow.port}`], ['Protocol', flow.proto]] }));
    if (isPrivate(flow.to)) return fail(topo.internet, 'Private addresses are not routed on the internet', `${flow.to} is a private (RFC 1918) address. Internet routers have no route for it and discard the packet. A VM with only a private IP cannot be addressed from outside.`);
    const dh = topo.hosts.find((h) => h.pip?.ip === flow.to);
    if (!dh) return fail(topo.internet, 'No resource owns this public IP', `Nothing in this environment has the public IP ${flow.to}. Without a public IP (or a load balancer, gateway or firewall in front) there is no way in from the internet.`);
    if (dh.pip!.node !== dh.id)
      push(
        st(dh.pip!.node, 'Public IP → private IP', `The public IP is its own Azure resource, associated with the IP configuration of ${dh.name}’s NIC. At the Azure edge the destination ${flow.to} is rewritten to the private address ${dh.ip}. The VM’s operating system never sees the public address.`, {
          packet: `${flow.to} → ${dh.ip}`,
          facts: [['Public IP', flow.to], ['Translated to', `${dh.name} · ${dh.ip}`]],
        }),
      );
    return deliver(dh.ip, srcIp, null);
  }

  // ----- from a VM inside a VNet -----
  const src = topo.hosts.find((h) => h.id === flow.from)!;
  const sub = subnet(src.subnet);
  const sv = vnet(sub.vnet);
  const scope = scopeOf(sub);
  const dsub = subnetOf(flow.to);
  origin = src.id;
  const p: Pkt = { src: src.ip, dst: flow.to, proto: flow.proto, port: flow.port };
  push(
    st(src.id, flow.label ?? `${src.name} opens a connection`, `${src.name} sends a ${flow.proto} packet to ${flow.to}, port ${flow.port}. These five values (the 5-tuple) are what every routing and security decision on the way is based on.`, {
      packet: `${flow.proto} → ${flow.to}:${flow.port}`,
      facts: [
        ['Source', `${src.ip} : ${sport}`],
        ['Destination', `${flow.to} : ${flow.port}`],
        ['Protocol', flow.proto],
        ['Source subnet', `${sub.name} · ${sub.cidr}`],
        ['Destination subnet', dsub ? `${dsub.name} · ${dsub.cidr}` : 'outside this VNet'],
      ],
    }),
  );
  if (!nic(src, 'Out', p, scope)) return { steps, ok: false };
  if (sub.nsg && !gate(sub.nsg, 'Out', p, scope, `Subnet NSG (${sub.name})`)) return { steps, ok: false };

  const routes = effectiveRoutes(topo, cfg, sub);
  const pick = pickRoute(routes, flow.to);
  const routeNode = sv.fabric ?? src.id;
  const hopText = (r: RouteEntry) => (r.hop === 'VirtualAppliance' ? `Virtual appliance ${r.ip ?? '?'}` : r.hop === 'None' ? 'None (drop)' : r.hop);
  const routeTable = (rows: RouteEntry[], chosen: RouteEntry): StepTable => ({
    title: 'Effective routes',
    cols: ['Source', 'Prefix', 'Next hop'],
    rows: rows.map((r) => ({ cells: [r.src, r.prefix, hopText(r)], mark: r === chosen ? 'pick' : undefined, dim: !inCidr(flow.to, r.prefix) })),
    note: 'Rows that do not contain the destination are greyed out. Among the rest the longest prefix wins; a user-defined route beats a default route of the same length.',
  });
  push(
    st(routeNode, `Routing: next hop is ${hopText(pick)}`, `Azure looks up ${flow.to} in the effective routes of the source NIC. ${routes.filter((r) => inCidr(flow.to, r.prefix)).length} routes contain that address; the most specific one is ${pick.prefix}${pick.src === 'User' ? ', a user-defined route from the subnet’s route table' : ''}. Routes decide where a packet goes next. They never allow or deny it.`, {
      table: routeTable(routes, pick),
      packet: `${pick.prefix} → ${pick.hop}`,
      more: 'There is no router VM in a virtual network. Routing is done by Azure’s software on every physical host, using this table. Default (system) routes exist automatically; a route table adds user-defined routes for a subnet.',
    }),
  );

  switch (pick.hop) {
    case 'VnetLocal':
      return deliver(flow.to, src.ip, sv.id);
    case 'VNetPeering':
      push(st(pick.via!, 'Across the VNet peering', 'Peered virtual networks exchange traffic directly over the Microsoft backbone, using private addresses. There is no gateway in between and no encryption is added.', { packet: tag }));
      return deliver(flow.to, src.ip, sv.id);
    case 'None':
      return fail(
        sub.rt && pick.src === 'User' ? sub.rt : routeNode,
        'No route: packet dropped',
        pick.src === 'User'
          ? `A user-defined route sends ${pick.prefix} to next hop “None”. Azure discards matching packets (a blackhole route).`
          : `${flow.to} is a private address that is not part of this VNet or of any directly peered VNet. Azure’s default route for ${pick.prefix} has next hop “None”, so the packet is dropped.`,
      );
    case 'Internet': {
      if (sub.nat) {
        push(
          st(sub.nat.node, 'NAT gateway: source address translation', `The subnet is associated with a NAT gateway. It replaces the private source ${src.ip}:${sport} with its public IP and a free port, and remembers the mapping for the reply.`, {
            packet: `SNAT → ${sub.nat.ip}`,
            table: { title: 'Translation entry (simulated)', cols: ['Inside', 'Outside', 'Destination'], rows: [{ cells: [`${src.ip}:${sport}`, `${sub.nat.ip}:1024`, `${flow.to}:${flow.port}`], mark: 'pick' }] },
          }),
        );
        return toExternal(sub.nat.ip);
      }
      if (src.pip) {
        push(st(src.pip.node, 'Outbound through the VM’s public IP', `The VM has an instance-level public IP. Azure rewrites the source ${src.ip} to ${src.pip.ip} on the way out.`, { packet: `SNAT → ${src.pip.ip}` }));
        return toExternal(src.pip.ip);
      }
      return fail(routeNode, 'No way out to the internet', `The route says “Internet”, but nothing can translate the private source address ${src.ip} into a public one: the subnet has no NAT gateway, the VM has no public IP, and no firewall or load balancer provides outbound access. Simplified: Azure’s legacy “default outbound access” is not modelled here; new virtual networks no longer get it.`);
    }
    case 'VirtualAppliance': {
      const nva = topo.hosts.find((h) => h.fw && h.ip === pick.ip);
      if (!nva)
        return fail(sub.rt ?? routeNode, 'Next hop does not exist', `The route table sends this traffic to a virtual appliance at ${pick.ip ?? '(no address)'}, but nothing has that address. Azure does not validate next hops. It forwards the packets there and they disappear.`);
      const nsub = subnet(nva.subnet);
      if (nsub.vnet !== sv.id) {
        const peer = topo.peerings.find((x) => (x.a === sv.id && x.b === nsub.vnet) || (x.b === sv.id && x.a === nsub.vnet));
        if (!peer) return fail(sub.rt ?? routeNode, 'Next hop is unreachable', `The next hop ${pick.ip} is in ${vnet(nsub.vnet).name}, which is not peered with ${sv.name}.`);
        push(st(peer.node, 'To the hub over the peering', `The next hop lives in ${vnet(nsub.vnet).name}. The peering carries the packet there. Its destination address is still ${flow.to}.`, { packet: tag }));
      }
      const fwRules = cfg.nsg[nva.id] ?? [];
      const { hit, table } = evaluate([...fwRules, def(65500, 'Default: deny everything else', 'Out', '*', '*', 'Deny')], p, scope, `${nva.name} · network rules`);
      const allow = hit.action === 'Allow';
      if (!allow)
        return fail(nva.id, `${nva.name}: DENIED`, `The firewall inspects the packet against its own rule collection. ${hit.priority === 65500 ? 'No rule allows it, so the built-in default deny applies.' : `Rule “${hit.name}” denies it.`} A firewall is deny-by-default: anything not explicitly allowed is dropped and logged.`, { table, hit: hit.id });
      push(st(nva.id, `${nva.name}: allowed`, `Unlike an NSG, the firewall is a real hop: the packet is sent to it, inspected, logged and forwarded. Rule “${hit.name}” allows this flow.`, { table, hit: hit.id, tone: 'auth', packet: `ALLOW · ${hit.name}`, states: { [nva.id]: 'allow' } }));
      const pick2 = pickRoute(effectiveRoutes(topo, cfg, nsub), flow.to);
      if (pick2.hop === 'VnetLocal') return deliver(flow.to, src.ip, null, true);
      if (pick2.hop === 'VNetPeering') {
        push(st(pick2.via!, 'Firewall forwards over a peering', `From the firewall’s own subnet the destination ${flow.to} is reachable through a peering, so the firewall forwards the packet there.`, { packet: tag }));
        return deliver(flow.to, src.ip, null, true);
      }
      if (pick2.hop === 'Internet' && nva.pip) {
        push(st(nva.id, 'Firewall performs source NAT', `For internet destinations the firewall replaces the private source address with its own public IP ${nva.pip.ip}. Every outbound connection of the organisation leaves through this one audited exit.`, { packet: `SNAT → ${nva.pip.ip}` }));
        return toExternal(nva.pip.ip);
      }
      return fail(nva.id, 'Firewall has no route', `The firewall cannot reach ${flow.to} from its own subnet, so it drops the packet.`);
    }
  }
}

/** Run several connections one after another (for proxies that open a new connection). Stops at the first failure. */
export function chain(...runs: (() => Result)[]): Result {
  const steps: Step[] = [];
  for (const run of runs) {
    const r = run();
    steps.push(...r.steps);
    if (!r.ok) return { steps, ok: false };
  }
  return { steps, ok: true };
}
