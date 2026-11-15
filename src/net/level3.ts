import { st, type Insight, type Knob, type LevelDef, type NetCfg, type NodeState, type Scenario, type Step, type Variant } from '../data/types';
import { chain, simulate } from './engine';
import { privateEndpointRun } from './level2';
import { API, SQL_PUBLIC, insight, mark, route, rule, topoFor } from './topo';

const T = (c: NetCfg) => topoFor(3, c.opts);
const DENY_REST = rule(4000, 'Deny-Other-VNet-Inbound', 'In', 'VirtualNetwork', '*', 'Any', '*', 'Deny');
const FW = '10.100.1.4';

/** The production configuration when everything is set up correctly. */
const base = (over: Partial<NetCfg> = {}): NetCfg => ({
  nsg: {
    nsgWeb: [rule(100, 'Allow-Gateway-To-Web', 'In', '10.0.0.0/24', '10.0.1.0/24', 'TCP', '443', 'Allow'), DENY_REST],
    nsgApp: [rule(100, 'Allow-Web-To-App-443', 'In', '10.0.1.0/24', '10.0.2.0/24', 'TCP', '443', 'Allow'), DENY_REST],
    nsgDb: [rule(100, 'Allow-App-To-Sql', 'In', '10.0.2.0/24', '10.0.3.0/24', 'TCP', '1433', 'Allow'), DENY_REST],
    nsgPeer: [rule(100, 'Allow-Prod-App', 'In', '10.0.2.0/24', '10.1.1.0/24', 'TCP', '443', 'Allow'), DENY_REST],
    hubfw: [rule(100, 'Allow-App-To-Payments-API', 'Out', '10.0.2.0/24', API, 'TCP', '443', 'Allow'), rule(110, 'Allow-App-To-Shared-Services', 'Out', '10.0.2.0/24', '10.1.1.0/24', 'TCP', '443', 'Allow')],
    ...over.nsg,
  },
  rt: { rtWeb: [], rtApp: [route('0.0.0.0/0', 'VirtualAppliance', FW), route('10.1.0.0/16', 'VirtualAppliance', FW)], ...over.rt },
  opts: { pip: 'off', peer: 'off', nat: 'off', dns: 'linked', ...over.opts },
});

interface Run {
  steps: Step[];
  ok?: boolean;
  insight?: Insight;
  states?: Record<string, NodeState>;
}

type Opt = [value: string, label: string, kind: Variant['kind']];

/** A scenario whose configurations are selected with one switch. The first option is the starting state. */
function scenario(id: string, name: string, blurb: string, key: string, label: string, opts: Opt[], make: (v: string) => NetCfg, run: (c: NetCfg, v: string) => Run): Scenario {
  const cfg = () => {
    const c = make(opts[0][0]);
    return { ...c, opts: { ...c.opts, [key]: opts[0][0] } };
  };
  const knobs: Knob[] = [{ key, label, options: opts.map(([value, text, kind]) => ({ value, label: text, kind, apply: () => make(value) })) }];
  const build = (c: NetCfg) => {
    const r = run(c, c.opts[key] ?? opts[0][0]);
    const off: Record<string, NodeState> = {};
    if (c.opts.pip !== 'on') off.pipWeb = 'removed';
    if (c.opts.peer !== 'on') off.peer = 'removed';
    if (c.opts.nat !== 'on') off.natgw = 'removed';
    return { steps: mark(r.steps, { ...off, ...r.states }), insight: r.insight };
  };
  return { id, name, blurb, cfg, build, knobs, steps: build(cfg()).steps };
}

const OUT = { from: 'app1', to: API, proto: 'TCP', port: 443, label: 'The application calls the payments API' } as const;

// ---------- shared analysis text ----------
const A_SHARED = {
  expected: 'vm-app1 (10.0.2.4) reaches the database’s private endpoint 10.0.3.5 on TCP 1433. Nothing else in the network can.',
  troubleshoot: 'Network Watcher → IP flow verify (or NSG diagnostics) with the exact source, destination, port and protocol names the denying rule within seconds. “Effective security rules” on the NIC shows subnet and NIC rules merged. The activity log shows who changed the NSG and when. Fix it by removing or narrowing the deny, not by stacking a broad allow on top.',
  soc: 'A sudden burst of denied flows from one subnet in the virtual network flow logs (if they are enabled). Was it a planned change, or containment of a real incident? After the fix: did it open more than the original rule allowed?',
  tradeoffs: 'NSGs cost nothing and are enforced at every NIC, but they only understand addresses and ports. Many narrow NSGs give tight segmentation and many places to make this mistake; one broad NSG is easy to operate and protects little. Reviewing rule changes as code is what keeps either design safe.',
};
const B_SHARED = {
  expected: 'Outbound calls from the application subnet follow the 0.0.0.0/0 user-defined route to the hub firewall (10.100.1.4), which inspects, logs and forwards them.',
  troubleshoot: 'Network Watcher → Next hop, for this VM and destination, shows the next-hop type and address really in effect. “Effective routes” on the NIC lists the user-defined route that overrides the default. Compare the next-hop address with the firewall’s private IP. Connection troubleshoot shows where the path ends.',
  soc: 'A route change that bypasses or blackholes the firewall is security-relevant: look for route table writes in the activity log. If traffic goes straight out, it no longer appears in the firewall log at all, which is a visibility gap an attacker would welcome.',
  tradeoffs: 'Forcing traffic through a firewall gives one audited exit and makes the firewall and the routes pointing at it a shared point of failure. A NAT gateway is simpler and cheaper and filters nothing. Azure does not check that a next hop exists.',
};
const C_SHARED = {
  expected: 'No VM is reachable from the internet on a management port. Administrators reach private addresses through Azure Bastion or a VPN, signed in with Entra ID.',
  troubleshoot: 'Defender for Cloud reports “Management ports should be closed on your virtual machines” and offers just-in-time access. List the public IPs in the subscription and every NSG rule with source Any or Internet. “Effective security rules” on the NIC shows what is really open.',
  soc: 'Windows security log on the VM: thousands of failed RDP logons from many countries, then one success. In flow logs: inbound 3389 from the internet, later new connections from that VM to other subnets (lateral movement). Microsoft Sentinel correlates the two.',
  tradeoffs: 'A public IP with an open port is the quickest way to get work done and the most common way in for attackers. Restricting the source address helps, but office addresses change and are shared by many people. Bastion has an hourly cost and adds a step for engineers; in return no VM is exposed.',
};
const E_SHARED = {
  expected: 'orders-sql.database.windows.net resolves to 10.0.3.5 inside the VNet. The connection stays on private addresses and reaches SQL through the private endpoint.',
  troubleshoot: 'Run nslookup for the server name from the VM: a private address means DNS is right, a public one means the private DNS zone is missing, not linked to this VNet, or bypassed by a custom DNS server. Check the zone’s virtual network links and its A record. Then test TCP 1433 with Connection troubleshoot.',
  soc: 'Firewall log entries for denied connections from an application subnet to a public SQL address. If such traffic is allowed instead, data is leaving the private path: check who enabled public access on the database.',
  tradeoffs: 'Private endpoints remove the public attack surface and add a DNS dependency that fails in confusing ways. With several VNets, custom DNS servers and on-premises resolvers, private DNS becomes a design topic of its own. A public endpoint with an IP allow-list is simpler and keeps the database addressable from the internet.',
};
const F_SHARED = {
  expected: 'The firewall allows exactly the outbound destinations the application needs (the payments API on TCP 443) and denies and logs everything else.',
  troubleshoot: 'Query the Azure Firewall logs (AZFWNetworkRule, AZFWApplicationRule) in Log Analytics for the source address: each entry names the rule collection and the action. A denied destination the application needs has to be added as a specific rule, never as “allow all for now”.',
  soc: 'With permissive rules: outbound connections to rare destinations or odd ports, large uploads, hits on threat-intelligence lists. With restrictive rules: a wave of denies right after a policy change, which is an availability incident, not an attack.',
  tradeoffs: 'A central firewall gives one policy and one log, and turns every rule change into a possible outage for every spoke. Too open and it is an expensive router; too closed and teams push for exceptions or bypasses. It also costs a fixed hourly fee plus per-gigabyte processing.',
};
const G_SHARED = {
  expected: 'Private VMs reach external services through a NAT gateway that translates their source address to a stable public IP. Nothing from the internet can start a connection to them.',
  troubleshoot: 'Azure Monitor metrics of the NAT gateway: “SNAT connection count” by state (attempted versus failed) and “dropped packets”. Effective routes confirm that 0.0.0.0/0 still points to the internet. On the application side, check whether connections are reused or opened per request.',
  soc: 'Outbound traffic from all VMs shares the NAT gateway’s address, so attribution needs flow logs. A sudden rise in outbound connections from one VM can be a scan or data exfiltration rather than load.',
  tradeoffs: 'NAT gateway is the simplest reliable outbound method and scales by adding public IPs. It does not filter. Routing through a firewall adds control and cost. Instance-level public IPs give outbound access and inbound exposure at the same time. Connection pooling in the application is the cheapest fix for port exhaustion.',
};
const H_SHARED = {
  expected: 'The production app in spoke 1 calls a shared service in spoke 2 (10.1.1.4:443), and the firewall in the hub sees and controls that traffic.',
  troubleshoot: 'Check, in this order: peering state on both sides (“Connected”), effective routes on the source NIC (is there any route for 10.1.0.0/16?), firewall logs, then the destination NSG with IP flow verify. Each layer can fail independently and the symptom is always the same timeout.',
  soc: 'A new direct peering between spokes creates a path that skips central inspection. Peering changes and route table changes belong in change monitoring.',
  tradeoffs: 'Direct peering is fast, cheap and invisible to the firewall; with many spokes it becomes a mesh nobody can reason about. Routing through the hub gives inspection and one place for policy, at the price of an extra hop, firewall processing cost and a shared dependency. “Use remote gateways” lets spokes share the hub’s VPN gateway.',
};

export const NET_LEVEL_3: LevelDef = {
  level: 3,
  name: 'Production Network Architecture',
  question: 'Why is it built this way, and how does it break?',
  intro:
    'An enterprise layout: a hub VNet with the shared firewall, gateway and Bastion; a production spoke with web, app and database tiers; a second spoke; an on-premises site and a second region. Each scenario starts with a realistic misconfiguration. Follow the packet to where it fails, read the analysis at the end of the run, then switch to the correct design or repair the rule yourself.',
  topics: ['Hub-and-spoke', 'North-south vs east-west', 'Public vs private entry', 'Segmentation', 'Central firewall', 'Forced routing', 'Private endpoints + DNS', 'NAT and SNAT ports', 'Non-transitive peering', 'Bastion', 'Hybrid connectivity', 'Multi-region', 'Flow logs', 'Network Watcher', 'Troubleshooting'],
  explicitEdges: true,
  extraEdges: [
    ['pcA', 'router'],
    ['router', 'isp'],
    ['isp', 'server'],
    ['isp', 'afd'],
    ['afd', 'appgw'],
    ['afd', 'region2'],
    ['isp', 'pipWeb'],
    ['pipWeb', 'nsgWeb'],
    ['appgw', 'fabric'],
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
    ['fabric', 'natgw'],
    ['natgw', 'isp'],
    ['fabric', 'peerHub1'],
    ['peerHub1', 'hubfw'],
    ['peerHub1', 'bastion'],
    ['hubfw', 'peerHub2'],
    ['peerHub2', 'nsgPeer'],
    ['nsgPeer', 'vmPeer'],
    ['hubfw', 'isp'],
    ['hubgw', 'router'],
    ['fabric', 'peer'],
    ['peer', 'nsgPeer'],
  ],
  assocEdges: [
    ['rtWeb', 'fabric'],
    ['rtApp', 'fabric'],
    ['pdns', 'fabric'],
    ['watcher', 'fabric'],
    ['hubgw', 'peerHub1'],
  ],
  scenarios: [
    scenario(
      'prod',
      'Healthy · a request through the production network',
      'North-south traffic enters through Front Door and the Application Gateway; east-west traffic moves between tiers; outbound traffic leaves through the hub firewall. Nothing here is broken.',
      'p',
      'Design',
      [['ok', 'Production configuration', 'good']],
      () => base(),
      (c) => {
        const t = T(c);
        const head = [
          st('pcA', 'A customer opens the shop', 'An HTTPS request from the internet. Traffic that enters or leaves the environment is called north-south.', { packet: 'GET https://shop.example.com', zoom: 0.9 }),
          st('afd', 'Front Door: the only public entry', 'The DNS name points at Front Door, a global proxy on Microsoft’s edge. It terminates TLS, applies WAF rules, and forwards to the healthy region. The workload’s VMs have no public IP at all.', { packet: 'WAF ✓ → origin', tone: 'auth' }),
          st('appgw', 'Application Gateway: into the VNet', 'The regional gateway accepts connections from Front Door only, then opens a new connection to a backend from its own private address, 10.0.0.4. From here on every address is private. Traffic between tiers inside the network is called east-west.', { packet: 'new connection from 10.0.0.4' }),
        ];
        const r = chain(
          () => simulate(t, c, { from: 'appgw', to: '10.0.1.4', proto: 'TCP', port: 443, label: 'Gateway → web tier', brief: true }),
          () => simulate(t, c, { from: 'web1', to: '10.0.2.4', proto: 'TCP', port: 443, label: 'Web tier → application tier', brief: true }),
          () => privateEndpointRun(t, c, true),
          () => simulate(t, c, { ...OUT, brief: true }),
        );
        return {
          steps: [...head, ...r.steps],
          insight: {
            expected: 'One public entry (Front Door), private tiers separated by subnet NSGs, the database reachable only through a private endpoint, and all outbound traffic leaving through the hub firewall.',
            actual: 'Exactly that. Every hop in this run was decided by a route or a rule you can open and edit on the map.',
            cause: 'Each layer answers a different question: WAF (is the HTTP request malicious?), NSG (may this address reach that port?), route table (where does it go next?), firewall (is this destination allowed?), private DNS (which address is the service?).',
            symptoms: 'None.',
            troubleshoot: 'Know the healthy path before an incident: record what “effective routes” and “effective security rules” look like for each tier, and keep a Connection Monitor test on the critical paths.',
            soc: 'Baselines: which subnets talk to which, which external destinations are normal, typical WAF block rates. Flow logs and firewall logs must be switched on in advance; they are not on by default.',
            tradeoffs: 'This design has many parts to buy, configure and keep consistent. It pays off for internet-facing systems with sensitive data and several teams. A small internal tool does not need it.',
          },
        };
      },
    ),

    scenario(
      'A',
      'A · Incorrect NSG rule (backend cannot reach its database)',
      'After a late-night “temporary lockdown” change, the production backend starts timing out on every database call.',
      'a',
      'Database subnet NSG',
      [
        ['bad', 'Misconfigured: broad deny above the allow', 'bad'],
        ['good', 'Correct: narrow allow', 'good'],
        ['without', 'No custom rules (flat network)', 'without'],
      ],
      (v) =>
        base({
          nsg: {
            nsgDb:
              v === 'bad'
                ? [rule(100, 'Deny-App-Subnet-Lockdown', 'In', '10.0.2.0/24', '*', 'Any', '*', 'Deny'), rule(110, 'Allow-App-To-Sql', 'In', '10.0.2.0/24', '10.0.3.0/24', 'TCP', '1433', 'Allow'), DENY_REST]
                : v === 'good'
                  ? base().nsg.nsgDb
                  : [],
          },
        }),
      (c, v) => {
        const t = T(c);
        const r = simulate(t, c, { from: 'app1', to: '10.0.3.5', proto: 'TCP', port: 1433, label: 'The backend opens a database connection' });
        const steps = [...r.steps];
        if (v === 'without') {
          const side = simulate(t, c, { from: 'web1', to: '10.0.3.5', proto: 'TCP', port: 1433, label: 'Meanwhile: the web tier tries the database directly', brief: true });
          steps.push(...side.steps);
          if (side.ok) steps.push(st('pe', 'The web tier can reach the database', 'With no custom rules, the default rule AllowVnetInBound lets every VM in the network open the database port. A compromised web server is one hop away from the data.', { tone: 'err', packet: 'no segmentation', states: { pe: 'warn' } }));
        }
        const text =
          v === 'without'
            ? { actual: 'The backend connects, and so can everything else in the VNet: the web tier reaches the database port directly.', cause: 'No custom rules. The default rules allow all traffic inside the virtual network.', symptoms: 'None, until a web server is compromised and the attacker finds the database open.' }
            : r.ok
              ? { actual: 'Allowed by the narrow rule; replies flow automatically because NSGs are stateful.', cause: 'A specific allow (app subnet → db subnet, TCP 1433) placed above a general deny for other VNet traffic.', symptoms: 'None. Other tiers that try the database time out, as intended.' }
              : {
                  actual: 'The first packet from 10.0.2.4 is dropped at the database subnet’s NSG. Nothing is sent back.',
                  cause: 'Rule 100 “Deny-App-Subnet-Lockdown” (10.0.2.0/24 → any, any port) has a lower priority number than rule 110 “Allow-App-To-Sql”, so the allow rule is never reached.',
                  symptoms: 'After 15–30 seconds the application logs SQL connection timeouts. Health checks fail and the gateway returns 502/503. Connections that were already open may keep working until they are recycled, so the outage arrives gradually.',
                  log: ['2026-11-15T02:14:07Z VNetFlowLog nsg-db rule=Deny-App-Subnet-Lockdown 10.0.2.4:49152 > 10.0.3.5:1433 TCP Inbound DENIED', 'IP flow verify → Access: Deny · Rule: nsg-db/Deny-App-Subnet-Lockdown', 'ActivityLog 02:11:40Z Microsoft.Network/networkSecurityGroups/securityRules/write caller=ops-oncall'],
                };
        return { steps, insight: insight(A_SHARED, text) };
      },
    ),

    scenario(
      'B',
      'B · Incorrect route table (traffic sent to a next hop that does not exist)',
      'Every external dependency of the application fails at once, while the application itself still looks healthy.',
      'b',
      '0.0.0.0/0 route on the application subnet',
      [
        ['bad', 'Misconfigured: next hop 10.100.1.40', 'bad'],
        ['good', 'Correct: next hop 10.100.1.4 (firewall)', 'good'],
        ['without', 'No user-defined route (NAT gateway)', 'without'],
      ],
      (v) => (v === 'without' ? base({ rt: { rtApp: [] }, opts: { nat: 'on' } }) : base({ rt: { rtApp: [route('0.0.0.0/0', 'VirtualAppliance', v === 'bad' ? '10.100.1.40' : FW), route('10.1.0.0/16', 'VirtualAppliance', FW)] } })),
      (c, v) => {
        const r = simulate(T(c), c, OUT);
        const text =
          v === 'without'
            ? { actual: 'The default route sends the packet to the internet through the NAT gateway. It works, with no inspection and no central log.', cause: 'No user-defined route on the subnet, so Azure’s default 0.0.0.0/0 → Internet applies.', symptoms: 'None for the application. A security policy that assumes all outbound traffic is filtered is silently not applied.' }
            : r.ok
              ? { actual: 'Routed to 10.100.1.4, allowed by rule “Allow-App-To-Payments-API”, and sent out with the firewall’s public IP as source.', cause: 'The next hop is the firewall’s real private address.', symptoms: 'None.' }
              : {
                  actual: 'Packets for the internet are forwarded toward 10.100.1.40. No device has that address, so they disappear. Traffic inside the VNet still works because the more specific 10.0.0.0/16 route wins.',
                  cause: 'A typo in the next-hop address of the 0.0.0.0/0 user-defined route: .40 instead of .4.',
                  symptoms: 'Payment API, package feeds, telemetry and OS updates all time out together. The application still answers health probes from inside the network, so dashboards may stay green while customers cannot pay.',
                  log: ['Next hop → type: VirtualAppliance · ip: 10.100.1.40 · routeTable: rt-app', 'AZFWNetworkRule: no entries from 10.0.2.4 since 14:02Z  (traffic is not reaching the firewall)', 'Connection troubleshoot 10.0.2.4 → 198.51.100.20:443 · Unreachable · hop 1: next hop not found'],
                };
        return { steps: r.steps, insight: insight(B_SHARED, text) };
      },
    ),

    scenario(
      'C',
      'C · Publicly exposed VM',
      'To “quickly fix something”, a web server was given a public IP and a rule that opens Remote Desktop to the world.',
      'c',
      'Management access to vm-web1',
      [
        ['open', 'Public IP + RDP open to any source', 'bad'],
        ['scoped', 'Public IP + RDP from the office IP only', 'alt'],
        ['bastion', 'No public IP · access through Bastion', 'good'],
      ],
      (v) =>
        base({
          opts: { pip: v === 'bastion' ? 'off' : 'on' },
          nsg: {
            nsgWeb: [
              rule(100, 'Allow-Gateway-To-Web', 'In', '10.0.0.0/24', '10.0.1.0/24', 'TCP', '443', 'Allow'),
              v === 'open' ? rule(300, 'Allow-RDP-Any', 'In', '*', '*', 'TCP', '3389', 'Allow') : v === 'scoped' ? rule(300, 'Allow-RDP-Office', 'In', '203.0.113.7', '10.0.1.0/24', 'TCP', '3389', 'Allow') : rule(300, 'Allow-RDP-From-Bastion', 'In', '10.100.2.0/26', '10.0.1.0/24', 'TCP', '3389', 'Allow'),
              DENY_REST,
            ],
          },
        }),
      (c, v) => {
        const t = T(c);
        const attack = simulate(t, c, { from: 'internet', fromNode: 'isp', fromIp: '198.51.100.99', to: '20.50.60.70', proto: 'TCP', port: 3389, label: 'An internet scanner tries Remote Desktop', brief: true });
        const steps = [...attack.steps];
        if (attack.ok) steps.push(st('web1', 'Exposed: password guessing begins', 'The login screen of a production server is reachable by anyone. Bots try common passwords around the clock; one weak or reused password is enough. From this VM the attacker is already inside the web subnet.', { tone: 'err', packet: 'brute force', states: { web1: 'warn' } }));
        else if (v === 'bastion') {
          steps.push(st('bastion', 'The engineer’s way in', 'An engineer signs in to Azure with Entra ID and multi-factor authentication and opens a session in Bastion over HTTPS. Bastion then connects to the VM’s private address.', { packet: 'HTTPS 443 → Bastion', tone: 'auth' }));
          steps.push(...simulate(t, c, { from: 'bastion', to: '10.0.1.4', proto: 'TCP', port: 3389, label: 'Bastion opens RDP to the private address', brief: true }).steps);
        } else steps.push(...simulate(t, c, { from: 'internet', fromNode: 'pcA', fromIp: '203.0.113.7', to: '20.50.60.70', proto: 'TCP', port: 3389, label: 'An engineer connects from the office', brief: true }).steps);
        const text = attack.ok
          ? {
              actual: 'Anyone on the internet can open TCP 3389 to the VM. The NSG allows it and the public IP delivers it.',
              cause: 'A public IP associated with the NIC, plus rule 300 “Allow-RDP-Any” with source * (any).',
              symptoms: 'None at first, which is the danger. Later: high CPU from logon attempts, account lockouts, and eventually an unknown administrator session.',
              log: ['SecurityEvent 4625 (logon failed) ×18 402 in 24 h · 311 distinct source IPs · target vm-web1', 'VNetFlowLog nsg-web rule=Allow-RDP-Any 198.51.100.99:50112 > 10.0.1.4:3389 TCP Inbound ALLOWED', 'Defender for Cloud · High · Management ports should be closed on your virtual machines'],
            }
          : v === 'bastion'
            ? { actual: 'The scanner finds nothing: the VM has no public address. Engineers reach it through Bastion on its private IP.', cause: 'No public IP on the NIC; RDP allowed only from the AzureBastionSubnet range.', symptoms: 'None. Engineers have one extra step to connect.' }
            : { actual: 'The scanner is denied by the NSG. An engineer at the office address gets through.', cause: 'RDP allowed only from the office’s public IP. The VM is still on the internet, protected by one rule.', symptoms: 'Works until the office IP changes or someone works from home. The usual “fix” is to widen the rule, which leads back to the open variant.' };
        return { steps, insight: insight(C_SHARED, text) };
      },
    ),

    scenario(
      'D',
      'D · Incorrect subnet and address planning',
      'Address ranges are decided once and are painful to change. Three common planning mistakes.',
      'd',
      'Address plan',
      [
        ['overlap', 'Overlapping range with on-premises', 'bad'],
        ['small', 'Subnet too small', 'bad'],
        ['wrong', 'VM deployed into the wrong subnet', 'bad'],
        ['good', 'Planned address space', 'good'],
      ],
      () => base(),
      (_c, v): Run => {
        const shared = {
          expected: 'Every network that will ever be connected (VNets, on-premises sites, partner networks) has its own non-overlapping range, subnets have room to grow, and each tier lives in the subnet whose rules were written for it.',
          troubleshoot: 'Compare the address spaces of everything that is peered or connected by VPN/ExpressRoute. Check free addresses per subnet in the portal. For a misplaced VM, “effective security rules” and “effective routes” on its NIC show which subnet’s policies it actually has.',
          soc: 'A workload in the wrong subnet may bypass the firewall route or sit inside a more trusted zone than intended. Review new NICs by subnet.',
          tradeoffs: 'Generous ranges cost nothing in Azure but private address space is finite inside a company. Small subnets enforce tidy segmentation and run out during scale-out. Renumbering later means redeploying resources, so spend the planning time first.',
        };
        if (v === 'overlap')
          return {
            states: { hubgw: 'warn', router: 'warn' },
            steps: [
              st('router', 'The office uses 10.0.0.0/16 too', 'The on-premises network was numbered years ago as 10.0.0.0/16, the same range later chosen for the production VNet.', { packet: 'on-prem: 10.0.0.0/16', tone: 'err', zoom: 0.9 }),
              st('hubgw', 'The gateway learns a conflicting route', 'The VPN connects, and the on-premises range is advertised into Azure. But 10.0.0.0/16 already means “this VNet”.', { packet: '10.0.0.0/16 = where?', tone: 'err' }),
              st('fabric', 'Local always wins', 'For a packet to an on-premises server at 10.0.2.50, the VNet’s own route for 10.0.0.0/16 matches. Azure delivers it locally, where no such machine exists. The same happens in reverse on-premises. VNet peering refuses overlapping ranges outright.', {
                packet: '10.0.2.50 → VnetLocal',
                tone: 'err',
                table: { title: 'Effective routes', cols: ['Source', 'Prefix', 'Next hop'], rows: [{ cells: ['Default', '10.0.0.0/16', 'VnetLocal'], mark: 'deny' }, { cells: ['Gateway', '10.0.0.0/16', 'Virtual network gateway'], dim: true }] },
              }),
              st('pcA', 'Neither side can reach the other', 'The tunnel is up and nothing flows. The only real fixes are renumbering one side or translating addresses at the gateway, both expensive.', { packet: '✗ unreachable', tone: 'err' }),
            ],
            insight: insight(shared, { actual: 'Hosts on both sides treat the other side’s addresses as local and never send them across the tunnel.', cause: 'The VNet address space overlaps the on-premises range.', symptoms: 'Hybrid connectivity “is configured” but only some addresses work, depending on which side owns them. Peering creation fails with an address-overlap error.' }),
          };
        if (v === 'small')
          return {
            states: { nsgApp: 'warn' },
            steps: [
              st('nsgApp', 'The application subnet was created as a /28', '16 addresses minus the 5 Azure reserves leaves 11 for workloads. It looked like plenty for three VMs.', { packet: '/28 → 11 usable', table: { title: 'Capacity of 10.0.2.0/28', cols: ['Item', 'Count'], rows: [{ cells: ['Total addresses', '16'] }, { cells: ['Reserved by Azure', '5'] }, { cells: ['Usable', '11'], mark: 'pick' }, { cells: ['In use', '11'], mark: 'deny' }] } }),
              st('nicApp1', 'Scale-out needs a 12th address', 'Under load the scale set tries to add an instance. A new NIC needs a free private IP in the subnet, and there is none.', { packet: 'allocate → none free', tone: 'err' }),
              st('app1', 'Scaling fails during the traffic peak', 'The deployment fails with a “subnet is full” error. Rolling upgrades fail too, because they briefly need extra instances. A subnet that contains resources cannot simply be resized into space that is already used by its neighbours.', { packet: '✗ SubnetIsFull', tone: 'err', states: { app1: 'warn' } }),
            ],
            insight: insight(shared, { actual: 'New instances cannot get an address, so capacity stops growing exactly when it is needed.', cause: 'The subnet range is too small for peak size plus upgrade headroom.', symptoms: 'Autoscale and deployment errors, rising latency, while existing instances keep running normally.', log: ['Deployment failed · Code: SubnetIsFull · Subnet app does not have enough capacity for 1 IP addresses'] }),
          };
        if (v === 'wrong')
          return {
            states: { vmDb: 'warn' },
            steps: [
              st('vmDb', 'A new application VM lands in the database subnet', 'Someone picked the wrong subnet in the deployment. The VM got 10.0.3.6. Subnet membership is fixed at NIC creation.', { packet: 'app VM @ 10.0.3.6', tone: 'err' }),
              st('nsgDb', 'It inherits the database subnet’s rules', 'The NSG here allows only TCP 1433 from the app subnet. Calls from the web tier to the new VM on 443 are denied. At the same time the VM sits beside the database, inside the zone the NSG was meant to protect.', { packet: 'DENY 443 · wrong zone', tone: 'err', states: { nsgDb: 'block' } }),
              st('fabric', 'And it has different routes', 'The database subnet has no route table, so this VM’s outbound traffic does not go through the firewall like the rest of the application tier.', { packet: 'no forced route', tone: 'err' }),
            ],
            insight: insight(shared, { actual: 'The VM is unreachable for its callers, reachable for things that should not reach it, and bypasses outbound inspection.', cause: 'NSGs and route tables attach to subnets. Choosing a subnet chooses a security zone and a routing policy.', symptoms: 'One instance behaves differently from its identical siblings: timeouts for some requests, and missing entries in firewall logs.' }),
          };
        return {
          steps: [
            st('fabric', 'One address plan for everything', 'On-premises keeps 10.0.0.0/16? Then Azure gets a different block, with one /16 per VNet and nothing overlapping anywhere it might be connected.', { packet: 'no overlaps', tone: 'res', table: { title: 'Address plan (example)', cols: ['Network', 'Range'], rows: [{ cells: ['On-premises', '192.168.0.0/16'] }, { cells: ['Hub VNet', '10.100.0.0/16'] }, { cells: ['Spoke 1 · production', '10.0.0.0/16'] }, { cells: ['Spoke 2 · shared services', '10.1.0.0/16'] }, { cells: ['Region 2', '10.50.0.0/16'] }] } }),
            st('nsgApp', 'Subnets sized for the peak', 'A /24 per tier: 251 usable addresses, enough for scale-out and upgrades, with most of the /16 still unassigned for future subnets.', { packet: '/24 → 251 usable', tone: 'res' }),
            st('app1', 'Placement by policy', 'Deployments name their subnet in code, and Azure Policy can refuse VMs in subnets reserved for other tiers.', { packet: 'right subnet ✓', tone: 'res', states: { app1: 'good' } }),
          ],
          insight: insight(shared, { actual: 'Networks connect without conflicts, tiers scale, and each VM gets the rules written for its tier.', cause: 'Addressing was planned before the first resource was deployed.', symptoms: 'None.' }),
        };
      },
    ),

    scenario(
      'E',
      'E · Private endpoint DNS failure',
      'The private endpoint exists and is healthy. The application still cannot reach its database.',
      'e',
      'How the application finds the database',
      [
        ['unlinked', 'Private DNS zone not linked', 'bad'],
        ['linked', 'Private DNS zone linked', 'good'],
        ['public', 'No private endpoint: public endpoint + allow-list', 'without'],
      ],
      (v) => (v === 'public' ? base({ opts: { dns: 'unlinked', sqlPublic: 'on' }, nsg: { hubfw: [...base().nsg.hubfw, rule(120, 'Allow-App-To-Sql-Public', 'Out', '10.0.2.0/24', SQL_PUBLIC, 'TCP', '1433', 'Allow')] } }) : base({ opts: { dns: v } })),
      (c, v) => {
        const r = privateEndpointRun(T(c), c);
        const text =
          v === 'public'
            ? { actual: 'The name resolves to the public address. The connection leaves through the firewall and reaches the database’s public endpoint, which accepts the firewall’s IP.', cause: 'No private endpoint is used. Access depends on the database’s IP allow-list and the firewall rule.', symptoms: 'None. The database is addressable from the internet and protected by credentials and an allow-list only.' }
            : r.ok
              ? { actual: 'DNS returns 10.0.3.5. The connection goes app subnet → db subnet → private endpoint → SQL over Private Link.', cause: 'The zone privatelink.database.windows.net is linked to the VNet and holds an A record for the endpoint.', symptoms: 'None.' }
              : {
                  actual: 'DNS returns the public address 52.10.20.30. The packet follows the default route to the hub firewall, which has no rule for that destination and drops it. The private endpoint is never contacted.',
                  cause: 'The private DNS zone is not linked to this virtual network (or a custom DNS server does not forward to Azure DNS), so the public record is returned.',
                  symptoms: 'Login timeouts to SQL from this VNet only. From a network where the zone is linked, the same connection string works, which makes it look like an application bug.',
                  log: ['nslookup orders-sql.database.windows.net → 52.10.20.30   (expected 10.0.3.5)', 'AZFWNetworkRule Deny TCP 10.0.2.4:49152 → 52.10.20.30:1433 · no rule matched'],
                };
        return { steps: r.steps, insight: insight(E_SHARED, text) };
      },
    ),

    scenario(
      'F',
      'F · Firewall misconfiguration',
      'Two connections leave the application VM: a legitimate call to the payments API, and malware calling its control server on port 4444.',
      'f',
      'Hub firewall policy',
      [
        ['permissive', 'Overly permissive: allow all outbound', 'bad'],
        ['restrictive', 'Overly restrictive: DNS only', 'bad'],
        ['scoped', 'Appropriately scoped', 'good'],
      ],
      (v) => base({ nsg: { hubfw: v === 'permissive' ? [rule(100, 'Allow-All-Outbound', 'Out', '*', '*', 'Any', '*', 'Allow')] : v === 'restrictive' ? [rule(100, 'Allow-DNS-Only', 'Out', '10.0.0.0/8', '*', 'UDP', '53', 'Allow')] : base().nsg.hubfw } }),
      (c) => {
        const t = T(c);
        const good = simulate(t, c, { ...OUT, brief: true });
        const bad = simulate(t, c, { from: 'app1', to: '203.0.113.66', proto: 'TCP', port: 4444, label: 'Malware on the VM calls its control server', brief: true });
        const steps = [...good.steps, ...bad.steps];
        if (good.ok && !bad.ok) steps.push(st('hubfw', 'The policy did its job', 'The business call passed and the unknown connection was stopped and logged. Deny-by-default only works when the allowed list is complete and specific.', { tone: 'res', packet: '1 allowed · 1 denied', states: { hubfw: 'good' } }));
        if (bad.ok) steps.push(st('isp', 'Data can leave unnoticed', 'The firewall forwarded a connection to an unknown address on an unusual port. With an “allow all” rule it is an expensive router: it logs the flow but stops nothing.', { tone: 'err', packet: 'exfiltration path open', states: { hubfw: 'warn' } }));
        const text = bad.ok
          ? { actual: 'Both connections are allowed: the payment call and the malware’s call home.', cause: 'A single rule allows any source to any destination on any port.', symptoms: 'None for the application. Stolen data and remote control traffic leave through the “secure” exit.', log: ['AZFWNetworkRule Allow TCP 10.0.2.4:49153 → 203.0.113.66:4444 · rule: Allow-All-Outbound', 'ThreatIntel Alert · destination 203.0.113.66 on Microsoft threat-intelligence feed'] }
          : good.ok
            ? { actual: 'The payment call is allowed by its specific rule. The malware’s connection matches no rule and is denied by default.', cause: 'Rules list the destinations the application needs; everything else falls to the default deny.', symptoms: 'None. The denied connection appears in the log and can raise an alert.', log: ['AZFWNetworkRule Deny TCP 10.0.2.4:49153 → 203.0.113.66:4444 · no rule matched'] }
            : { actual: 'The malware is blocked, and so is the payments API. Nothing except DNS leaves the network.', cause: 'The policy was tightened without listing what the application legitimately needs.', symptoms: 'Checkout fails for every customer immediately after the policy change. The application reports timeouts to the payment provider.', log: ['AZFWNetworkRule Deny TCP 10.0.2.4:49152 → 198.51.100.20:443 · no rule matched  (×4 210 in 5 min)'] };
        return { steps, insight: insight(F_SHARED, text) };
      },
    ),

    scenario(
      'G',
      'G · NAT gateway and outbound connectivity',
      'How a VM with only a private address calls the internet, and three ways that goes wrong. In this scenario the subnet has no firewall route, so the NAT gateway is the exit.',
      'g',
      'Outbound path of the application subnet',
      [
        ['none', 'No outbound method', 'without'],
        ['nat', 'NAT gateway', 'good'],
        ['exhausted', 'NAT gateway under SNAT port exhaustion', 'bad'],
        ['route', 'Wrong route: 0.0.0.0/0 → None', 'bad'],
      ],
      (v) => base({ rt: { rtApp: v === 'route' ? [route('0.0.0.0/0', 'None')] : [] }, opts: { nat: v === 'none' ? 'off' : 'on' } }),
      (c, v) => {
        const r = simulate(T(c), c, OUT);
        let steps = r.steps;
        let ok = r.ok;
        if (v === 'exhausted' && r.ok) {
          const ports = 64512;
          const demand = 70000;
          const at = steps.findIndex((s) => s.node === 'natgw');
          steps = [
            ...steps.slice(0, at + 1),
            st('natgw', 'SNAT ports run out', `The application opens a new connection for every request and never reuses them. Each connection to the same destination needs its own source port on the NAT gateway’s public IP. One public IP provides ${ports.toLocaleString('en-US')} ports; the application wants ${demand.toLocaleString('en-US')} at once.`, {
              tone: 'err',
              packet: 'no free SNAT port',
              states: { natgw: 'block' },
              table: { title: 'SNAT ports toward 198.51.100.20:443 (simulated)', cols: ['Item', 'Count'], rows: [{ cells: ['Public IPs on the NAT gateway', '1'] }, { cells: ['Ports available', ports.toLocaleString('en-US')] }, { cells: ['Concurrent connections wanted', demand.toLocaleString('en-US')] }, { cells: ['Connections that fail', (demand - ports).toLocaleString('en-US')], mark: 'deny' }] },
            }),
            st('app1', 'Intermittent outbound failures', 'Some calls succeed and others time out, with no pattern the application can see. Adding a second public IP doubles the ports; reusing connections removes the problem.', { tone: 'err', packet: 'timeouts (some)' }),
          ];
          ok = false;
        }
        const text =
          v === 'none'
            ? { actual: 'The route says “Internet”, but nothing translates the private source address, so the packet cannot leave.', cause: 'No NAT gateway on the subnet, no public IP on the VM, no firewall or load balancer providing outbound access.', symptoms: 'The VM cannot reach package repositories, external APIs or licensing servers. Inbound requests through the gateway still work, which is confusing.' }
            : v === 'route'
              ? { actual: 'The user-defined route drops everything that is not inside the VNet before it can reach the NAT gateway.', cause: 'A 0.0.0.0/0 route with next hop None overrides the default internet route.', symptoms: 'Identical to having no outbound method, although the NAT gateway is present and healthy.', log: ['Next hop → type: None · routeTable: rt-app'] }
              : ok
                ? { actual: 'The NAT gateway rewrites 10.0.2.4 to 20.50.60.99 and tracks the flow. The reply is translated back. Nothing can connect inward.', cause: 'A NAT gateway associated with the subnet takes precedence for outbound traffic.', symptoms: 'None. The external API sees one stable address it can allow-list.' }
                : { actual: 'Connections beyond the available source ports cannot be created and are dropped.', cause: 'Too many simultaneous connections to one destination through one public IP.', symptoms: 'Sporadic timeouts on outbound calls under load, disappearing when traffic drops. Often blamed on the remote API.', log: ['AzureMetrics NatGateway SNATConnectionCount state=Failed total=5488', 'AzureMetrics NatGateway DroppedPackets total=16 464'] };
        return { steps, insight: insight(G_SHARED, text) };
      },
    ),

    scenario(
      'H',
      'H · VNet peering and routing between spokes',
      'Both spokes are peered with the hub. That alone does not let them talk to each other.',
      'h',
      'Path from spoke 1 to spoke 2',
      [
        ['none', 'Hub peerings only (no route)', 'bad'],
        ['hub', 'Route through the hub firewall', 'good'],
        ['direct', 'Direct peering between the spokes', 'alt'],
        ['nsg', 'Routed, but destination NSG not updated', 'bad'],
      ],
      (v) =>
        base({
          rt: { rtApp: v === 'none' || v === 'direct' ? [route('0.0.0.0/0', 'VirtualAppliance', FW)] : base().rt.rtApp },
          opts: { peer: v === 'direct' ? 'on' : 'off' },
          nsg: v === 'nsg' ? { nsgPeer: [DENY_REST] } : {},
        }),
      (c, v) => {
        const r = simulate(T(c), c, { from: 'app1', to: '10.1.1.4', proto: 'TCP', port: 443, label: 'Production app calls a shared service in spoke 2' });
        const text =
          v === 'none'
            ? { actual: 'Spoke 1 has routes for its own range and for the hub, and none for 10.1.0.0/16. The address falls under Azure’s default 10.0.0.0/8 → None route and is dropped.', cause: 'Peering is not transitive. Spoke 1 ⇄ hub and hub ⇄ spoke 2 do not add up to spoke 1 ⇄ spoke 2.', symptoms: 'Timeouts to every address in spoke 2, while both spokes can reach the hub.', log: ['Next hop 10.0.2.4 → 10.1.1.4 · type: None'] }
            : v === 'direct'
              ? { actual: 'The direct peering adds a 10.1.0.0/16 → VNet peering route. Traffic flows between the spokes without passing the firewall.', cause: 'A third peering, spoke 1 ⇄ spoke 2.', symptoms: 'None. The connection is absent from the firewall log.' }
              : r.ok
                ? { actual: 'A user-defined route sends 10.1.0.0/16 to the hub firewall, which allows the flow and forwards it over the second peering.', cause: 'Route in the spoke, rule on the firewall, “allow forwarded traffic” on the peerings, and an NSG rule in spoke 2.', symptoms: 'None. One extra hop of latency.' }
                : { actual: 'Routing and the firewall are correct. The packet reaches spoke 2 and is denied by the subnet’s NSG.', cause: 'The destination NSG has no rule for the production app’s subnet. Peering and routes create a path; they never grant permission.', symptoms: 'The same timeout as with no route at all, which is why each layer has to be checked in turn.', log: ['IP flow verify → Access: Deny · Rule: nsg-shared/DenyAllInBound'] };
        return { steps: r.steps, insight: insight(H_SHARED, text) };
      },
    ),

    scenario(
      'I',
      'I · Hub-and-spoke versus a single VNet',
      'The same outbound call in two architectures. Neither is wrong; they fit different organisations.',
      'i',
      'Network architecture',
      [
        ['hub', 'Hub-and-spoke', 'alt'],
        ['single', 'Single VNet', 'alt'],
      ],
      (v) => (v === 'single' ? base({ rt: { rtApp: [] }, opts: { nat: 'on' } }) : base()),
      (c, v): Run => {
        const r = simulate(T(c), c, OUT);
        const single = v === 'single';
        return {
          steps: r.steps,
          states: single ? { hubfw: 'removed', bastion: 'removed', hubgw: 'removed', peerHub1: 'removed', peerHub2: 'removed' } : undefined,
          insight: {
            expected: single ? 'One VNet with subnets per tier, NSGs between them, and a NAT gateway for outbound traffic.' : 'Shared services in a hub; each workload in its own spoke; all inter-spoke and outbound traffic inspected centrally.',
            actual: single ? 'The call leaves directly through the NAT gateway: three decisions (NSG, route, NAT) and it is out.' : 'The call crosses a peering, is inspected and logged by the firewall, and leaves with the firewall’s address.',
            cause: single ? 'Fewer components: no peerings, no user-defined routes, no firewall.' : 'User-defined routes in every spoke point at the hub firewall.',
            symptoms: single ? 'Simple to understand and debug. No central outbound filtering, and every workload shares one address space and one blast radius.' : 'More hops and more configuration, and a firewall outage or bad rule affects every spoke at once.',
            troubleshoot: single ? 'Effective routes and NSG diagnostics on one NIC usually tell the whole story.' : 'A failure can sit in the spoke route table, the peering, the firewall policy or the destination NSG. Runbooks and central logging are part of the design.',
            soc: single ? 'Visibility depends on flow logs alone; there is no choke point to watch.' : 'One log and one policy for all outbound and cross-workload traffic.',
            tradeoffs: 'A single VNet suits one team with one or a few applications: lowest cost, least to operate. Hub-and-spoke suits many teams or strict compliance: isolation between workloads, shared gateways and inspection, at a fixed monthly cost for the firewall and gateway and with real operational overhead. Start simple and split when a concrete need appears.',
          },
        };
      },
    ),

    scenario(
      'J',
      'J · Regional network failure',
      'A VNet lives in one region. When that region’s network fails, everything in it is unreachable, however well its subnets were designed.',
      'j',
      'Deployment',
      [
        ['single', 'Single region', 'without'],
        ['multi', 'Two regions behind Front Door', 'good'],
      ],
      () => base(),
      (_c, v): Run => {
        const down: Record<string, NodeState> = { appgw: 'down', fabric: 'down', hubfw: 'down' };
        const shared = {
          expected: 'Customers reach the application even when one Azure region has a network outage.',
          troubleshoot: 'Azure Service Health shows platform incidents per region. Front Door’s origin health and Connection Monitor show which origins respond. During an outage the question is not “which rule is wrong” but “is failover working, and is the second region complete?”',
          soc: 'Failover moves traffic to an environment that may be less watched. Confirm that WAF policy, firewall rules, logging and alerts in region 2 are identical, or attackers get an easier target during the incident.',
          tradeoffs: 'A second region roughly doubles network cost (gateways, firewalls, public IPs) and adds data replication, configuration drift and failover testing. Availability zones inside one region protect against data-center failures for far less. Go multi-region when a regional outage would cost more than running two.',
        };
        const head = [
          st('appgw', 'Region 1 loses network connectivity', 'A regional incident makes every endpoint in East US unreachable. Zone redundancy does not help: all zones are in the affected region.', { packet: 'East US: unreachable', tone: 'err', zoom: 0.8, states: down }),
          st('afd', 'Front Door’s health probes fail', 'Front Door probes each origin every few seconds. After several consecutive failures it marks the East US origin unhealthy.', { packet: 'probe ✗ ✗ ✗', tone: 'err' }),
        ];
        if (v === 'single')
          return {
            steps: [...head, st('afd', 'No healthy origin left', 'There is nowhere else to send traffic.', { packet: '503', tone: 'err', states: { afd: 'warn' } }), st('pcA', 'The site is down', 'Customers see errors until the region recovers. Nothing in your own configuration can shorten the outage.', { packet: '503 Service Unavailable', tone: 'err', zoom: 0.9 })],
            insight: insight(shared, { actual: 'Front Door has one origin, and it is unreachable.', cause: 'All networking, compute and data are in one region.', symptoms: 'Total outage for the duration of the regional incident.' }),
          };
        return {
          steps: [
            ...head,
            st('region2', 'Traffic shifts to the second region', 'West Europe has its own VNets (10.50.0.0/16), gateway, firewall and private endpoints, deployed from the same templates. Front Door sends new requests there.', { packet: '→ West Europe', tone: 'res', states: { region2: 'good' } }),
            st('pcA', 'Customers are served, a little slower', 'Requests from America now travel further. Sessions continue if data was replicated. A few requests failed during the seconds Front Door needed to notice.', { packet: '200 OK', tone: 'res', zoom: 0.9 }),
          ],
          insight: insight(shared, { actual: 'Front Door routes around the failed region within about half a minute.', cause: 'A complete second deployment with non-overlapping address space, and a global entry point that monitors both.', symptoms: 'A short burst of errors, then higher latency for some users.' }),
        };
      },
    ),
  ],
};
