import type { Insight, NetCfg, NodeState, NsgRule, RouteRow, Step, ZoneInfo } from '../data/types';
import { parseCidr, type Topo } from './engine';

export const rule = (priority: number, name: string, dir: 'In' | 'Out', src: string, dst: string, proto: NsgRule['proto'], port: string, action: NsgRule['action']): NsgRule => ({
  id: `${name}-${priority}`,
  name,
  priority,
  dir,
  src,
  dst,
  proto,
  port,
  action,
});
export const route = (prefix: string, hop: RouteRow['hop'], ip?: string): RouteRow => ({ id: `${prefix}-${hop}`, prefix, hop, ip });

export const SQL_PUBLIC = '52.10.20.30';
export const SQL_NAME = 'orders-sql.database.windows.net';
export const API = '198.51.100.20';

/** The Azure environment of Network Mode levels 2 and 3, as the simulation engine sees it. */
export function topoFor(level: number, o: Record<string, string>): Topo {
  const hub = level >= 3;
  return {
    internet: 'isp',
    vnets: [
      { id: 'vnet1', name: hub ? 'Spoke 1' : 'VNet-1', space: ['10.0.0.0/16'], fabric: 'fabric' },
      { id: 'vnet2', name: hub ? 'Spoke 2' : 'VNet-2', space: ['10.1.0.0/16'] },
      ...(hub ? [{ id: 'hub', name: 'Hub VNet', space: ['10.100.0.0/16'] }] : []),
    ],
    subnets: [
      { id: 'sAgw', vnet: 'vnet1', name: 'gateway', cidr: '10.0.0.0/24' },
      { id: 'sWeb', vnet: 'vnet1', name: 'web', cidr: '10.0.1.0/24', nsg: 'nsgWeb', rt: 'rtWeb' },
      { id: 'sApp', vnet: 'vnet1', name: 'app', cidr: '10.0.2.0/24', nsg: 'nsgApp', rt: 'rtApp', nat: o.nat === 'on' ? { node: 'natgw', ip: '20.50.60.99' } : undefined },
      { id: 'sDb', vnet: 'vnet1', name: 'db', cidr: '10.0.3.0/24', nsg: 'nsgDb' },
      { id: 'sPeer', vnet: 'vnet2', name: 'shared', cidr: '10.1.1.0/24', nsg: 'nsgPeer' },
      ...(hub
        ? [
            { id: 'hGw', vnet: 'hub', name: 'GatewaySubnet', cidr: '10.100.0.0/27' },
            { id: 'hFw', vnet: 'hub', name: 'AzureFirewallSubnet', cidr: '10.100.1.0/26' },
            { id: 'hBas', vnet: 'hub', name: 'AzureBastionSubnet', cidr: '10.100.2.0/26' },
          ]
        : [
            { id: 'sFw', vnet: 'vnet1', name: 'AzureFirewallSubnet', cidr: '10.0.4.0/26' },
            { id: 'sGw', vnet: 'vnet1', name: 'GatewaySubnet', cidr: '10.0.5.0/27' },
          ]),
    ],
    hosts: [
      { id: 'appgw', name: 'Application Gateway', ip: '10.0.0.4', subnet: 'sAgw', ports: [443] },
      { id: 'web1', name: 'vm-web1', ip: '10.0.1.4', subnet: 'sWeb', nic: 'nicWeb1', pip: o.pip === 'on' ? { ip: '20.50.60.70', node: 'pipWeb' } : undefined, ports: [443, 3389] },
      { id: 'web2', name: 'vm-web2', ip: '10.0.1.5', subnet: 'sWeb', ports: [8080] },
      { id: 'app1', name: 'vm-app1', ip: '10.0.2.4', subnet: 'sApp', nic: 'nicApp1', ports: [443] },
      { id: 'vmDb', name: 'vm-db', ip: '10.0.3.4', subnet: 'sDb', ports: [1433] },
      { id: 'pe', name: 'the private endpoint', ip: '10.0.3.5', subnet: 'sDb', ports: [1433] },
      { id: 'vmPeer', name: 'vm-shared', ip: '10.1.1.4', subnet: 'sPeer', ports: [443] },
      ...(hub
        ? [
            { id: 'hubfw', name: 'Azure Firewall', ip: '10.100.1.4', subnet: 'hFw', ports: [], fw: true, pip: { ip: '20.60.1.4', node: 'hubfw' } },
            { id: 'bastion', name: 'Azure Bastion', ip: '10.100.2.4', subnet: 'hBas', ports: [] },
          ]
        : [{ id: 'fw', name: 'Azure Firewall', ip: '10.0.4.4', subnet: 'sFw', ports: [], fw: true, pip: { ip: '20.50.60.80', node: 'fw' } }]),
    ],
    peerings: [
      ...(hub
        ? [
            { a: 'vnet1', b: 'hub', node: 'peerHub1' },
            { a: 'hub', b: 'vnet2', node: 'peerHub2' },
          ]
        : []),
      ...(o.peer === 'on' ? [{ a: 'vnet1', b: 'vnet2', node: 'peer' }] : []),
    ],
    externals: [
      { ip: API, node: 'server', name: 'The external API', ports: [443] },
      {
        ip: SQL_PUBLIC,
        node: 'sqlsvc',
        name: 'Azure SQL (public endpoint)',
        ports: o.sqlPublic === 'on' ? [1433] : [],
        refuse: 'This is the database’s public endpoint, and public network access is disabled on the server. The connection is refused. The application was supposed to arrive through the private endpoint.',
      },
    ],
  };
}

/** Put node states on the first step so they are visible for the whole run. */
export function mark(steps: Step[], states: Record<string, NodeState>): Step[] {
  if (!steps.length) return steps;
  const [first, ...rest] = steps;
  return [{ ...first, states: { ...states, ...first.states } }, ...rest];
}

export const insight = (shared: Pick<Insight, 'expected' | 'troubleshoot' | 'soc' | 'tradeoffs'>, v: Pick<Insight, 'actual' | 'cause' | 'symptoms'> & { log?: string[] }): Insight => ({ ...shared, ...v });

const ABOUT: Record<string, string> = {
  vnet1: 'A virtual network is a private address space that you define, isolated from every other customer and from your own other VNets. It exists in one region and spans all its availability zones. It is a logical construct: there is no dedicated router or switch behind it.',
  vnet2: 'A second, completely separate virtual network. Its address space must not overlap with any network it is to be connected to.',
  hub: 'The hub holds services shared by all spokes: the firewall, the hybrid gateway and Bastion. Spokes peer with the hub, never with each other, so traffic between them can be inspected in one place.',
  sub: 'A subnet is a slice of the VNet’s address space. It is the unit to which a network security group, a route table and a NAT gateway are attached, so resources with different security needs belong in different subnets. Azure reserves five addresses in every subnet: the network address, .1 (default gateway), .2 and .3 (Azure DNS) and the broadcast address.',
  svc: 'Some services need a subnet of their own, often with a fixed name (GatewaySubnet, AzureFirewallSubnet, AzureBastionSubnet). Other subnets can be delegated to a service, which lets that service place its own resources there.',
  lan1: 'One local network (one broadcast domain). Every device here shares the first 24 bits of its address and can reach the others directly through the switch.',
  lan2: 'A second local network attached to another interface of the router. Devices here cannot hear broadcasts from the first LAN; all traffic between the two passes the router.',
};

/** Details shown when a VNet or subnet label is clicked. */
export function zoneInfo(zone: string, level: number, cfg: NetCfg): ZoneInfo | undefined {
  if (zone === 'lan1') return { title: 'LAN', sub: '192.168.1.0/24', about: ABOUT.lan1, facts: [['Range', '192.168.1.0 – 192.168.1.255'], ['Total addresses', '256'], ['Usable for hosts', '254 (network and broadcast excluded)'], ['Default gateway', '192.168.1.1'], ['Broadcast', '192.168.1.255']] };
  if (zone === 'lan2') return { title: 'Second subnet', sub: '192.168.2.0/24', about: ABOUT.lan2, facts: [['Range', '192.168.2.0 – 192.168.2.255'], ['Usable for hosts', '254'], ['Default gateway', '192.168.2.1']] };
  if (level < 2) return undefined;
  const t = topoFor(level, cfg.opts);
  const v = t.vnets.find((x) => x.id === zone);
  if (v) {
    const subs = t.subnets.filter((s) => s.vnet === v.id);
    const peers = t.peerings.filter((p) => p.a === v.id || p.b === v.id).map((p) => t.vnets.find((x) => x.id === (p.a === v.id ? p.b : p.a))!.name);
    return {
      title: v.name,
      sub: v.space.join(', '),
      about: ABOUT[v.id],
      facts: [
        ['Address space', v.space.join(', ')],
        ['Total addresses', parseCidr(v.space[0]).size.toLocaleString('en-US')],
        ['Subnets', subs.map((s) => `${s.name} ${s.cidr}`).join(' · ')],
        ['Peered with', peers.length ? peers.join(', ') : 'nothing (isolated)'],
        ['Scope', 'One region, all availability zones'],
      ],
    };
  }
  const s = t.subnets.find((x) => x.id === zone);
  if (!s) return undefined;
  const c = parseCidr(s.cidr);
  const hosts = t.hosts.filter((h) => h.subnet === s.id);
  const service = !s.nsg;
  return {
    title: `${s.name} subnet`,
    sub: s.cidr,
    about: service ? ABOUT.svc : ABOUT.sub,
    facts: [
      ['CIDR range', s.cidr],
      ['Total addresses', String(c.size)],
      ['Usable', `${c.size - 5} (Azure reserves 5)`],
      ['Assigned', hosts.length ? hosts.map((h) => `${h.ip} ${h.name}`).join(' · ') : 'none'],
      ['Free', String(c.size - 5 - hosts.length)],
      ['Network security group', s.nsg ? `${s.nsg} (${(cfg.nsg[s.nsg] ?? []).length} custom rules)` : 'none'],
      ['Route table', s.rt ? `${s.rt} (${(cfg.rt[s.rt] ?? []).length} user-defined routes)` : 'none (default routes only)'],
      ['NAT gateway', s.nat ? s.nat.ip : 'none'],
    ],
  };
}
