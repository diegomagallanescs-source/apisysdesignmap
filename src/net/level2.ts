import { st, type Built, type Knob, type LevelDef, type NetCfg, type Scenario, type Step } from '../data/types';
import { simulate, type Result } from './engine';
import { API, SQL_NAME, SQL_PUBLIC, mark, route, rule, topoFor } from './topo';

const T = (c: NetCfg) => topoFor(2, c.opts);
const DENY_REST = rule(4000, 'Deny-Other-VNet-Inbound', 'In', 'VirtualNetwork', '*', 'Any', '*', 'Deny');

/** Starting configuration of the Level 2 environment. Scenarios override parts of it. */
const base = (over: Partial<NetCfg> = {}): NetCfg => ({
  nsg: {
    nsgWeb: [rule(100, 'Allow-HTTPS-From-Internet', 'In', 'Internet', '10.0.1.0/24', 'TCP', '443', 'Allow')],
    nsgApp: [rule(100, 'Allow-Web-To-App-443', 'In', '10.0.1.0/24', '10.0.2.0/24', 'TCP', '443', 'Allow'), DENY_REST],
    nsgDb: [rule(100, 'Allow-App-To-Sql', 'In', '10.0.2.0/24', '10.0.3.0/24', 'TCP', '1433', 'Allow'), DENY_REST],
    nsgPeer: [],
    fw: [rule(100, 'Allow-Web-To-App', 'Out', '10.0.1.0/24', '10.0.2.0/24', 'TCP', '443', 'Allow')],
    ...over.nsg,
  },
  rt: { rtWeb: [], rtApp: [], ...over.rt },
  opts: { pip: 'on', peer: 'on', nat: 'on', dns: 'linked', ...over.opts },
});

const withNsg = (c: NetCfg, id: string, rules: NetCfg['nsg'][string]): NetCfg => ({ ...c, nsg: { ...c.nsg, [id]: rules } });
const withRt = (c: NetCfg, id: string, routes: NetCfg['rt'][string]): NetCfg => ({ ...c, rt: { ...c.rt, [id]: routes } });

const scenario = (id: string, name: string, blurb: string, cfg: () => NetCfg, run: (c: NetCfg) => Result | Built, knobs?: Knob[]): Scenario => {
  const build = (c: NetCfg): Built => {
    const r = run(c);
    const off: Record<string, 'removed'> = {};
    if (c.opts.pip !== 'on') off.pipWeb = 'removed';
    if (c.opts.peer !== 'on') off.peer = 'removed';
    if (c.opts.nat !== 'on') off.natgw = 'removed';
    return { steps: mark(r.steps, off), insight: 'insight' in r ? r.insight : undefined };
  };
  return { id, name, blurb, cfg, build, knobs, steps: build(cfg()).steps };
};

const WEB_TO_APP = { from: 'web1', to: '10.0.2.4', proto: 'TCP', port: 443, label: 'Web tier calls the application tier' } as const;

/** Private endpoint access starts with a DNS lookup; the answer decides everything that follows. */
function dnsStep(c: NetCfg): { ip: string; step: Step } {
  const linked = c.opts.dns === 'linked';
  const ip = linked ? '10.0.3.5' : SQL_PUBLIC;
  return {
    ip,
    step: st('pdns', linked ? 'DNS returns the private address' : 'DNS returns the PUBLIC address', linked ? `The VM asks Azure DNS for ${SQL_NAME}. Because the private DNS zone is linked to this VNet, the name resolves to the private endpoint, ${ip}. The application’s connection string did not change.` : `The VM asks Azure DNS for ${SQL_NAME}. The private DNS zone is not linked to this VNet, so the lookup falls through to public DNS and returns the server’s public address, ${ip}. The private endpoint exists, but nothing tells the client to use it.`, {
      tone: linked ? 'res' : 'err',
      packet: `${SQL_NAME.split('.')[0]} → ${ip}`,
      states: { pdns: linked ? 'good' : 'warn' },
      table: {
        title: 'Name resolution',
        cols: ['Step', 'Result'],
        rows: [
          { cells: [SQL_NAME, 'CNAME → orders-sql.privatelink.database.windows.net'] },
          { cells: ['privatelink zone linked to VNet?', linked ? 'yes' : 'no'], mark: linked ? 'allow' : 'deny' },
          { cells: ['Final answer', linked ? '10.0.3.5 (private endpoint)' : `${SQL_PUBLIC} (public endpoint)`], mark: 'pick' },
        ],
      },
    }),
  };
}

export function privateEndpointRun(topo: ReturnType<typeof T>, c: NetCfg, brief = false): Result {
  const dns = dnsStep(c);
  const r = simulate(topo, c, { from: 'app1', to: dns.ip, proto: 'TCP', port: 1433, label: 'The application connects to its database', brief });
  const steps = [...(brief ? [] : [st('app1', 'The application looks up its database', `The connection string contains a name, ${SQL_NAME}, not an address. The first network action is a DNS query.`, { packet: `${SQL_NAME.split('.')[0]} → ?` })]), dns.step, ...r.steps];
  if (r.ok && dns.ip === '10.0.3.5')
    steps.splice(steps.length - (brief ? 0 : 1), 0, st('sqlsvc', 'Private Link carries it to the service', 'The private endpoint is a network interface that stands for this one database. Azure carries the connection from it to the SQL service over the Microsoft backbone. It never touches the internet, and the database needs no public endpoint.', { tone: 'res', packet: 'Private Link', states: { sqlsvc: 'good' } }));
  return { steps, ok: r.ok };
}

export const NET_LEVEL_2: LevelDef = {
  level: 2,
  name: 'Azure Networking',
  question: 'How do cloud resources communicate?',
  intro:
    'An Azure virtual network, 10.0.0.0/16, with web, application and database subnets. Every connection here is computed from the real configuration: routes are chosen by longest prefix match and NSG rules by priority. Click an NSG or route table, edit it in this panel, and the packet’s fate changes. Click a subnet or VNet label for its details.',
  topics: ['VNets and address spaces', 'Subnets', 'NIC and IP configuration', 'Private vs public IP', 'Network security groups', 'Rule priority', 'Stateful filtering', 'System and user-defined routes', 'Longest prefix match', 'VNet peering', 'Private endpoints', 'Private DNS', 'NAT gateway', 'Azure Firewall', 'Load Balancer vs Application Gateway'],
  explicitEdges: true,
  extraEdges: [
    ['pcA', 'router'],
    ['router', 'isp'],
    ['isp', 'server'],
    ['isp', 'pipWeb'],
    ['isp', 'lb'],
    ['isp', 'appgw'],
    ['pipWeb', 'nsgWeb'],
    ['lb', 'nsgWeb'],
    ['appgw', 'nsgWeb'],
    ['nsgWeb', 'nicWeb1'],
    ['nicWeb1', 'web1'],
    ['nsgWeb', 'web2'],
    ['nsgWeb', 'fabric'],
    ['fabric', 'nsgApp'],
    ['nsgApp', 'nicApp1'],
    ['nicApp1', 'app1'],
    ['fabric', 'nsgDb'],
    ['nsgDb', 'vmDb'],
    ['nsgDb', 'pe'],
    ['pe', 'sqlsvc'],
    ['fabric', 'fw'],
    ['fabric', 'natgw'],
    ['natgw', 'isp'],
    ['fabric', 'peer'],
    ['peer', 'nsgPeer'],
    ['nsgPeer', 'vmPeer'],
    ['fabric', 'vpngw'],
    ['vpngw', 'router'],
  ],
  assocEdges: [
    ['rtWeb', 'fabric'],
    ['rtApp', 'fabric'],
    ['pdns', 'fabric'],
    ['watcher', 'fabric'],
  ],
  scenarios: [
    {
      id: 'create',
      name: 'Tour · how a VM gets its network identity',
      blurb: 'What Azure actually does when you create a virtual machine in a subnet, and why it is not the DHCP story from Level 1.',
      cfg: base,
      steps: [
        st('fabric', 'A VNet is an address space, not a device', 'VNet-1 is defined as 10.0.0.0/16: 65 536 private addresses that belong to you. Nothing physical was installed. Azure’s software on each host makes it behave like an isolated network. Other customers can use the same range without conflict.', { packet: '10.0.0.0/16', zoom: 0.8, facts: [['Address space', '10.0.0.0/16'], ['Scope', 'one region'], ['Isolation', 'no traffic in or out unless you connect it']] }),
        st('nsgApp', 'A subnet is selected', 'You place the new VM in the application subnet, 10.0.2.0/24. The subnet decides which NSG and which route table will apply to it. Azure keeps five of the 256 addresses for itself, so the first address a VM can get is .4.', {
          packet: '10.0.2.0/24',
          table: { title: 'Addresses in 10.0.2.0/24', cols: ['Address', 'Used for'], rows: [{ cells: ['10.0.2.0', 'network address'], dim: true }, { cells: ['10.0.2.1', 'default gateway (Azure)'], dim: true }, { cells: ['10.0.2.2 – .3', 'Azure DNS mapping'], dim: true }, { cells: ['10.0.2.4 – .254', '251 usable'], mark: 'pick' }, { cells: ['10.0.2.255', 'broadcast address'], dim: true }] },
        }),
        st('nicApp1', 'Azure creates a network interface', 'A NIC is a separate resource. It is created in the subnet and carries an IP configuration. The VM does not own an address; the NIC does.', { packet: 'nic-app1', zoom: 1.3 }),
        st('nicApp1', 'A private IP is allocated', 'Azure’s control plane takes the next free address in the subnet, 10.0.2.4, and writes it into the NIC’s IP configuration. “Dynamic” allocation means Azure chose it; the address then stays with the NIC until the NIC is deleted or moved. “Static” means you chose it.', {
          packet: '10.0.2.4',
          tone: 'res',
          zoom: 1.3,
          facts: [['IP configuration', 'ipconfig1'], ['Private IP', '10.0.2.4'], ['Allocation', 'Dynamic (assigned by Azure)'], ['Public IP', 'none']],
          more: 'The guest operating system still runs a DHCP client, and it does receive 10.0.2.4 that way. But the answer comes from the Azure platform itself and always contains exactly the address configured on the NIC. There is no DHCP server for you to run, no pool, and no risk of a lease handing the address to another machine.',
        }),
        st('app1', 'The NIC is attached to the VM', 'The VM boots with this NIC. A VM can have several NICs, and a NIC several IP configurations, for example to host multiple sites or to sit in two subnets.', { packet: 'vm-app1 · 10.0.2.4', tone: 'res', states: { app1: 'good' } }),
        st('pipWeb', 'A public IP is optional', 'By default a VM has only its private address. A public IP is another resource that you associate with an IP configuration, as on vm-web1. Azure translates between the two at its edge; inside the VM you will only ever see the private address.', { packet: '20.50.60.70 ⇄ 10.0.1.4' }),
        st('nsgApp', 'Effective security rules', 'What can reach the VM is the combination of the NSG on its subnet and the NSG on its NIC, if any. For inbound traffic the subnet NSG is evaluated first, then the NIC NSG; both must allow. For outbound traffic the order is reversed.', { packet: 'subnet NSG + NIC NSG', tone: 'auth' }),
        st('fabric', 'Effective routes', 'Where the VM’s packets go is decided by the subnet’s effective routes: Azure’s default routes, plus any user-defined routes from the subnet’s route table. The following scenarios put both to work.', {
          packet: 'system routes',
          table: { title: 'Default (system) routes of every subnet in VNet-1', cols: ['Prefix', 'Next hop'], rows: [{ cells: ['10.0.0.0/16', 'VnetLocal'] }, { cells: ['10.1.0.0/16', 'VNetPeering'] }, { cells: ['0.0.0.0/0', 'Internet'] }, { cells: ['10.0.0.0/8 · 172.16.0.0/12 · 192.168.0.0/16', 'None (drop)'] }] },
        }),
      ],
    },
    scenario('same', '1 · VM to VM in the same subnet', 'vm-web1 calls vm-web2 on port 8080. No routing device is involved, but the subnet’s NSG still is.', base, (c) => simulate(T(c), c, { from: 'web1', to: '10.0.1.5', proto: 'TCP', port: 8080, label: 'vm-web1 calls its neighbour' })),
    scenario(
      'cross',
      '2 · VM to VM across subnets (edit the NSG)',
      'vm-web1 (10.0.1.4) connects to vm-app1 (10.0.2.4) on TCP 443. Follow the route lookup and both NSG evaluations, then change a rule and run it again.',
      base,
      (c) => simulate(T(c), c, WEB_TO_APP),
      [
        {
          key: 'quick',
          label: 'Quick changes to the app subnet NSG (or click the NSG and edit it yourself)',
          options: [
            { value: 'base', label: 'Baseline rules', kind: 'good', apply: (c) => withNsg(c, 'nsgApp', base().nsg.nsgApp) },
            { value: 'deny', label: 'Add Deny TCP 443 from web', kind: 'bad', apply: (c) => withNsg(c, 'nsgApp', [rule(90, 'Deny-Web-443', 'In', '10.0.1.0/24', '10.0.2.0/24', 'TCP', '443', 'Deny'), ...base().nsg.nsgApp]) },
            { value: 'port', label: 'Allow rule on wrong port (8443)', kind: 'bad', apply: (c) => withNsg(c, 'nsgApp', [rule(100, 'Allow-Web-To-App-8443', 'In', '10.0.1.0/24', '10.0.2.0/24', 'TCP', '8443', 'Allow'), DENY_REST]) },
          ],
        },
      ],
    ),
    scenario(
      'inblock',
      '3 · Inbound connection blocked by an NSG',
      'Someone added a deny rule with a lower priority number than the existing allow rule. Lower numbers are evaluated first.',
      () => base({ nsg: { nsgApp: [rule(100, 'Deny-Web-Subnet', 'In', '10.0.1.0/24', '*', 'Any', '*', 'Deny'), rule(200, 'Allow-Web-To-App-443', 'In', '10.0.1.0/24', '10.0.2.0/24', 'TCP', '443', 'Allow'), DENY_REST] } }),
      (c) => simulate(T(c), c, WEB_TO_APP),
      [
        {
          key: 'fix',
          label: 'Rule order on the app subnet NSG',
          options: [
            { value: 'bad', label: 'Deny at 100, Allow at 200', kind: 'bad', apply: (c) => withNsg(c, 'nsgApp', [rule(100, 'Deny-Web-Subnet', 'In', '10.0.1.0/24', '*', 'Any', '*', 'Deny'), rule(200, 'Allow-Web-To-App-443', 'In', '10.0.1.0/24', '10.0.2.0/24', 'TCP', '443', 'Allow'), DENY_REST]) },
            { value: 'good', label: 'Allow at 100, Deny at 200', kind: 'good', apply: (c) => withNsg(c, 'nsgApp', [rule(100, 'Allow-Web-To-App-443', 'In', '10.0.1.0/24', '10.0.2.0/24', 'TCP', '443', 'Allow'), rule(200, 'Deny-Web-Subnet', 'In', '10.0.1.0/24', '*', 'Any', '*', 'Deny'), DENY_REST]) },
          ],
        },
      ],
    ),
    scenario(
      'outblock',
      '4 · Outbound connection blocked by an NSG',
      'The destination would accept the connection, but the packet never leaves the source subnet. NSGs filter in both directions.',
      () => base({ nsg: { nsgWeb: [rule(100, 'Deny-Outbound-To-App', 'Out', '10.0.1.0/24', '10.0.2.0/24', 'Any', '*', 'Deny')] } }),
      (c) => simulate(T(c), c, WEB_TO_APP),
      [
        {
          key: 'fix',
          label: 'Outbound rule on the web subnet NSG',
          options: [
            { value: 'bad', label: 'Deny outbound to app subnet', kind: 'bad', apply: (c) => withNsg(c, 'nsgWeb', [rule(100, 'Deny-Outbound-To-App', 'Out', '10.0.1.0/24', '10.0.2.0/24', 'Any', '*', 'Deny')]) },
            { value: 'good', label: 'No outbound restriction', kind: 'good', apply: (c) => withNsg(c, 'nsgWeb', []) },
          ],
        },
      ],
    ),
    scenario(
      'route',
      '5 · Incorrect route table',
      'A user-defined route on the web subnet is meant to send traffic for the app subnet through the firewall. The next-hop address has a typo.',
      () => base({ rt: { rtWeb: [route('10.0.2.0/24', 'VirtualAppliance', '10.0.4.99')] } }),
      (c) => simulate(T(c), c, WEB_TO_APP),
      [
        {
          key: 'rt',
          label: 'Route for 10.0.2.0/24 on the web subnet (or click the route table and edit it)',
          options: [
            { value: 'bad', label: 'Next hop 10.0.4.99 (nothing there)', kind: 'bad', apply: (c) => withRt(c, 'rtWeb', [route('10.0.2.0/24', 'VirtualAppliance', '10.0.4.99')]) },
            { value: 'fw', label: 'Next hop 10.0.4.4 (the firewall)', kind: 'good', apply: (c) => withRt(c, 'rtWeb', [route('10.0.2.0/24', 'VirtualAppliance', '10.0.4.4')]) },
            { value: 'none', label: 'No user-defined route', kind: 'without', apply: (c) => withRt(c, 'rtWeb', []) },
            { value: 'drop', label: 'Next hop None (blackhole)', kind: 'bad', apply: (c) => withRt(c, 'rtWeb', [route('10.0.2.0/24', 'None')]) },
          ],
        },
      ],
    ),
    scenario(
      'nopip',
      '6 · A VM without a public IP',
      'Someone on the internet tries to reach vm-web1. Without a public IP there is no address to send the packet to.',
      () => base({ opts: { pip: 'off' } }),
      (c) => simulate(T(c), c, { from: 'internet', fromNode: 'pcA', to: '20.50.60.70', proto: 'TCP', port: 443, label: 'A user on the internet opens the site' }),
      [
        {
          key: 'pip',
          label: 'Public IP on vm-web1',
          options: [
            { value: 'off', label: 'No public IP', kind: 'without' },
            { value: 'on', label: 'Public IP 20.50.60.70 associated', kind: 'alt' },
          ],
        },
      ],
    ),
    scenario(
      'pipnsg',
      '7 · A public IP with a restrictive NSG',
      'vm-web1 has a public IP, but its subnet’s NSG has no custom rules. A public IP makes a VM addressable; it does not make it open.',
      () => base({ nsg: { nsgWeb: [] } }),
      (c) => {
        const first = simulate(T(c), c, { from: 'internet', fromNode: 'pcA', to: '20.50.60.70', proto: 'TCP', port: 443, label: 'A user on the internet opens the site' });
        if (c.opts.open !== 'any') return first;
        const rdp = simulate(T(c), c, { from: 'internet', fromNode: 'isp', fromIp: '198.51.100.99', to: '20.50.60.70', proto: 'TCP', port: 3389, label: 'Meanwhile, a scanner tries Remote Desktop', brief: true });
        return { ok: first.ok, steps: [...first.steps, ...rdp.steps, st('web1', 'The same rule exposes the management port', 'Allowing “any port from any source” made the website work, and also put RDP on the internet. Automated scanners find such ports within minutes and start guessing passwords.', { tone: 'err', packet: 'RDP exposed', states: { web1: 'warn' } })] };
      },
      [
        {
          key: 'open',
          label: 'Inbound rules on the web subnet NSG',
          options: [
            { value: 'none', label: 'Default rules only', kind: 'without', apply: (c) => withNsg(c, 'nsgWeb', []) },
            { value: 'scoped', label: 'Allow TCP 443 from Internet', kind: 'good', apply: (c) => withNsg(c, 'nsgWeb', [rule(100, 'Allow-HTTPS-From-Internet', 'In', 'Internet', '10.0.1.0/24', 'TCP', '443', 'Allow')]) },
            { value: 'any', label: 'Allow everything from anywhere', kind: 'bad', apply: (c) => withNsg(c, 'nsgWeb', [rule(100, 'Allow-Any-Any', 'In', '*', '*', 'Any', '*', 'Allow')]) },
          ],
        },
      ],
    ),
    scenario(
      'peering',
      '8 · VNet peering',
      'vm-web1 calls vm-shared (10.1.1.4) in a different virtual network. Two VNets are isolated from each other until something connects them.',
      () => base({ opts: { peer: 'off' } }),
      (c) => simulate(T(c), c, { from: 'web1', to: '10.1.1.4', proto: 'TCP', port: 443, label: 'vm-web1 calls a service in VNet-2' }),
      [
        {
          key: 'peer',
          label: 'Peering between VNet-1 and VNet-2',
          options: [
            { value: 'off', label: 'Not peered', kind: 'without' },
            { value: 'on', label: 'Peered', kind: 'good' },
          ],
        },
      ],
    ),
    scenario(
      'pe',
      '9 · Private endpoint access',
      'vm-app1 connects to Azure SQL by name. Whether the connection stays private depends on what DNS answers.',
      base,
      (c) => privateEndpointRun(T(c), c),
      [
        {
          key: 'dns',
          label: 'Private DNS zone privatelink.database.windows.net',
          options: [
            { value: 'linked', label: 'Linked to VNet-1', kind: 'good' },
            { value: 'unlinked', label: 'Not linked', kind: 'bad' },
          ],
        },
      ],
    ),
    scenario(
      'nat',
      '10 · Outbound access through a NAT gateway',
      'vm-app1 has no public IP and calls an external API. Something must translate its private source address.',
      () => base({ opts: { nat: 'off' } }),
      (c) => simulate(T(c), c, { from: 'app1', to: API, proto: 'TCP', port: 443, label: 'The application calls an external API' }),
      [
        {
          key: 'nat',
          label: 'NAT gateway on the application subnet',
          options: [
            { value: 'off', label: 'No outbound method', kind: 'without' },
            { value: 'on', label: 'NAT gateway associated', kind: 'good' },
          ],
        },
      ],
    ),
  ],
};
