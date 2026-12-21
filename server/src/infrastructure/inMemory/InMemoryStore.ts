import crypto from 'node:crypto';
import { type CompatibilityRuleRecord, type ConfigOption } from '../../domain/configurator/CompatibilityRuleEngine.js';
import { AuditEvent } from '../../domain/entities/AuditEvent.js';
import { ConfiguratorSession } from '../../domain/entities/ConfiguratorSession.js';
import { ContentItem } from '../../domain/entities/ContentItem.js';
import { Enquiry } from '../../domain/entities/Enquiry.js';
import { MediaAsset } from '../../domain/entities/MediaAsset.js';
import { type DomainCategory, OutboxEvent } from '../../domain/entities/OutboxEvent.js';
import { Product } from '../../domain/entities/Product.js';
import { Project } from '../../domain/entities/Project.js';
import { ResearchArticle } from '../../domain/entities/ResearchArticle.js';
import { type PermissionDefinition, type Role, User } from '../../domain/entities/User.js';
import { type IFileStorage, type PlatformSettings } from '../../domain/repositories.js';
import { type PermissionCode, type UUID } from '../../domain/types.js';
import { computeChecksum, hashPassword } from '../crypto.js';

export interface StoreSnapshot {
  contentItems: Map<UUID, ContentItem>;
  projects: Map<UUID, Project>;
  products: Map<UUID, Product>;
  research: Map<UUID, ResearchArticle>;
  domains: Map<UUID, DomainCategory>;
  mediaAssets: Map<UUID, MediaAsset>;
  users: Map<UUID, User>;
  roles: Map<UUID, Role>;
  permissions: Map<UUID, PermissionDefinition>;
  enquiries: Map<UUID, Enquiry>;
  auditEvents: AuditEvent[];
  outboxEvents: Map<UUID, OutboxEvent>;
  configOptions: Map<UUID, ConfigOption>;
  compatibilityRules: Map<UUID, CompatibilityRuleRecord>;
  configuratorSessions: Map<UUID, ConfiguratorSession>;
  settings: PlatformSettings;
}

export class InMemoryStore {
  public contentItems = new Map<UUID, ContentItem>();
  public projects = new Map<UUID, Project>();
  public products = new Map<UUID, Product>();
  public research = new Map<UUID, ResearchArticle>();
  public domains = new Map<UUID, DomainCategory>();
  public mediaAssets = new Map<UUID, MediaAsset>();
  public users = new Map<UUID, User>();
  public roles = new Map<UUID, Role>();
  public permissions = new Map<UUID, PermissionDefinition>();
  public enquiries = new Map<UUID, Enquiry>();
  public auditEvents: AuditEvent[] = [];
  public outboxEvents = new Map<UUID, OutboxEvent>();
  public configOptions = new Map<UUID, ConfigOption>();
  public compatibilityRules = new Map<UUID, CompatibilityRuleRecord>();
  public configuratorSessions = new Map<UUID, ConfiguratorSession>();
  public settings: PlatformSettings = {
    siteTitle: 'TechToVate',
    tagline: 'Engineering Beyond Boundaries',
    contactEmail: 'engineering@techtovate.com',
    enquiryNotificationEmail: 'ops@techtovate.com',
    maintenanceMode: false,
    configuratorEnabled: true,
    publicCacheTtlSeconds: 60,
    emailProvider: 'mock',
    updatedAt: '2026-12-15T01:00:00.000Z',
    updatedBy: null,
  };

  snapshot(): StoreSnapshot {
    return {
      contentItems: new Map(Array.from(this.contentItems.entries(), ([k, v]) => [k, v.clone()])),
      projects: new Map(Array.from(this.projects.entries(), ([k, v]) => [k, v.clone()])),
      products: new Map(Array.from(this.products.entries(), ([k, v]) => [k, v.clone()])),
      research: new Map(Array.from(this.research.entries(), ([k, v]) => [k, v.clone()])),
      domains: new Map(this.domains),
      mediaAssets: new Map(this.mediaAssets),
      users: new Map(this.users),
      roles: new Map(this.roles),
      permissions: new Map(this.permissions),
      enquiries: new Map(this.enquiries),
      auditEvents: [...this.auditEvents],
      outboxEvents: new Map(this.outboxEvents),
      configOptions: new Map(this.configOptions),
      compatibilityRules: new Map(this.compatibilityRules),
      configuratorSessions: new Map(this.configuratorSessions),
      settings: { ...this.settings },
    };
  }

  restore(snap: StoreSnapshot): void {
    this.contentItems = snap.contentItems;
    this.projects = snap.projects;
    this.products = snap.products;
    this.research = snap.research;
    this.domains = snap.domains;
    this.mediaAssets = snap.mediaAssets;
    this.users = snap.users;
    this.roles = snap.roles;
    this.permissions = snap.permissions;
    this.enquiries = snap.enquiries;
    this.auditEvents = snap.auditEvents;
    this.outboxEvents = snap.outboxEvents;
    this.configOptions = snap.configOptions;
    this.compatibilityRules = snap.compatibilityRules;
    this.configuratorSessions = snap.configuratorSessions;
    this.settings = snap.settings;
  }
}

function makeBlueprintSvg(title: string, code: string, accent = '#06B6D4'): Buffer {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 480" width="800" height="480">
  <defs>
    <pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse">
      <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#1E293B" stroke-width="1"/>
    </pattern>
  </defs>
  <rect width="800" height="480" fill="#0B0F14"/>
  <rect width="800" height="480" fill="url(#grid)" opacity="0.65"/>
  <rect x="28" y="28" width="744" height="424" rx="10" fill="none" stroke="${accent}" stroke-opacity="0.35" stroke-width="1.5"/>
  <circle cx="400" cy="235" r="120" fill="none" stroke="${accent}" stroke-width="1.5" stroke-dasharray="6 6" opacity="0.7"/>
  <circle cx="400" cy="235" r="76" fill="none" stroke="#38BDF8" stroke-width="1.2" opacity="0.45"/>
  <path d="M240 235 L560 235 M400 95 L400 375 M305 140 L495 330 M495 140 L305 330" stroke="${accent}" stroke-width="1.2" opacity="0.45"/>
  <circle cx="305" cy="140" r="28" fill="#111722" stroke="${accent}" stroke-width="2"/>
  <circle cx="495" cy="140" r="28" fill="#111722" stroke="${accent}" stroke-width="2"/>
  <circle cx="305" cy="330" r="28" fill="#111722" stroke="${accent}" stroke-width="2"/>
  <circle cx="495" cy="330" r="28" fill="#111722" stroke="${accent}" stroke-width="2"/>
  <rect x="358" y="205" width="84" height="60" rx="8" fill="#111722" stroke="${accent}" stroke-width="2"/>
  <text x="52" y="68" fill="${accent}" font-family="monospace" font-size="14" letter-spacing="2">TECHTOVATE // ${code}</text>
  <text x="52" y="422" fill="#E2E8F0" font-family="sans-serif" font-size="22" font-weight="600">${title}</text>
</svg>`;
  return Buffer.from(svg, 'utf8');
}

export async function seedInMemoryStore(store: InMemoryStore, fileStorage: IFileStorage): Promise<void> {
  const now = '2026-12-15T01:00:00.000Z';

  // 1. Permissions (all 13 PermissionCodes)
  const permissionList: Array<{ id: string; code: PermissionCode; description: string }> = [
    { id: 'perm-content-read', code: 'CONTENT_READ', description: 'View CMS drafts, reviews and published records' },
    { id: 'perm-content-create', code: 'CONTENT_CREATE', description: 'Create new CMS drafts' },
    { id: 'perm-content-edit', code: 'CONTENT_EDIT', description: 'Edit draft and published content' },
    { id: 'perm-content-review', code: 'CONTENT_REVIEW', description: 'Review submissions and request changes' },
    { id: 'perm-content-publish', code: 'CONTENT_PUBLISH', description: 'Publish or unpublish content items' },
    { id: 'perm-content-archive', code: 'ARCHIVE_CONTENT', description: 'Archive or restore content items' },
    { id: 'perm-media-upload', code: 'MEDIA_UPLOAD', description: 'Upload new media assets' },
    { id: 'perm-media-delete', code: 'MEDIA_DELETE', description: 'Delete unused media assets' },
    { id: 'perm-enquiry-manage', code: 'ENQUIRY_MANAGE', description: 'Review and close visitor enquiries' },
    { id: 'perm-user-manage', code: 'USER_MANAGE', description: 'Manage CMS user accounts and statuses' },
    { id: 'perm-role-manage', code: 'ROLE_MANAGE', description: 'Manage roles and permission bindings' },
    { id: 'perm-settings-manage', code: 'SETTINGS_MANAGE', description: 'Modify platform settings and configurator rules' },
    { id: 'perm-audit-read', code: 'AUDIT_READ', description: 'Inspect immutable audit trail and outbox status' },
  ];
  for (const p of permissionList) {
    store.permissions.set(p.id, p);
  }

  // 2. Roles
  const roleAdmin: Role = {
    id: 'role-admin',
    name: 'Administrator',
    description: 'Full operational authority including publishing, user management, settings, and audit logs.',
    permissions: permissionList.map((p) => p.code),
    createdAt: now,
  };
  const roleReviewer: Role = {
    id: 'role-reviewer',
    name: 'Reviewer',
    description: 'Technical reviewer with approval, publishing, archive, and enquiry triage rights.',
    permissions: [
      'CONTENT_READ',
      'CONTENT_REVIEW',
      'CONTENT_PUBLISH',
      'ARCHIVE_CONTENT',
      'ENQUIRY_MANAGE',
      'AUDIT_READ',
    ],
    createdAt: now,
  };
  const roleEditor: Role = {
    id: 'role-editor',
    name: 'Editor',
    description: 'Content author who can create/edit drafts, submit for review, and upload media (cannot publish).',
    permissions: ['CONTENT_READ', 'CONTENT_CREATE', 'CONTENT_EDIT', 'MEDIA_UPLOAD'],
    createdAt: now,
  };
  store.roles.set(roleAdmin.id, roleAdmin);
  store.roles.set(roleReviewer.id, roleReviewer);
  store.roles.set(roleEditor.id, roleEditor);

  // 3. Users
  const adminUser = new User({
    id: 'user-admin-01',
    email: 'admin@techtovate.com',
    passwordHash: hashPassword('Admin@12345!'),
    displayName: 'Dr. Aarav Mehta (Lead Architect)',
    status: 'active',
    roleIds: [roleAdmin.id],
    createdAt: now,
    updatedAt: now,
  });
  const reviewerUser = new User({
    id: 'user-reviewer-01',
    email: 'reviewer@techtovate.com',
    passwordHash: hashPassword('Review@12345!'),
    displayName: 'Elena Vance (Flight Safety Reviewer)',
    status: 'active',
    roleIds: [roleReviewer.id],
    createdAt: now,
    updatedAt: now,
  });
  const editorUser = new User({
    id: 'user-editor-01',
    email: 'editor@techtovate.com',
    passwordHash: hashPassword('Editor@12345!'),
    displayName: 'Devansh Khanna (Systems Editor)',
    status: 'active',
    roleIds: [roleEditor.id],
    createdAt: now,
    updatedAt: now,
  });
  store.users.set(adminUser.id, adminUser);
  store.users.set(reviewerUser.id, reviewerUser);
  store.users.set(editorUser.id, editorUser);

  // 4. Media Assets (in-memory SVG blueprints)
  const mediaDefs = [
    {
      id: 'media-resqdrone',
      key: 'seed-resqdrone-blueprint.svg',
      name: 'resqdrone-blueprint.svg',
      alt: 'ResQDrone X4 autonomous search and rescue quadrotor airframe blueprint',
      title: 'ResQDrone X4 — Autonomous SAR Platform',
      code: 'TTV-UAV-01',
      accent: '#06B6D4',
    },
    {
      id: 'media-stratos',
      key: 'seed-stratos-link.svg',
      name: 'stratos-link-telemetry.svg',
      alt: 'StratosLink high-altitude BVLOS telemetry relay pod diagram',
      title: 'StratosLink — BVLOS Stratospheric Relay',
      code: 'TTV-AERO-02',
      accent: '#38BDF8',
    },
    {
      id: 'media-helios',
      key: 'seed-helios-vtol.svg',
      name: 'helios-hybrid-vtol.svg',
      alt: 'Helios VTOL long-endurance fixed-wing hybrid airframe architecture',
      title: 'Helios VTOL — Hybrid Endurance Airframe',
      code: 'TTV-UAV-03',
      accent: '#22D3EE',
    },
    {
      id: 'media-aegis',
      key: 'seed-aegis-avionics.svg',
      name: 'aegis-nav-core.svg',
      alt: 'Aegis Nav Core triple-redundant IMU and flight controller schematic',
      title: 'Aegis Nav Core — Triple-Redundant Avionics',
      code: 'TTV-AVN-04',
      accent: '#10B981',
    },
    {
      id: 'media-cryo',
      key: 'seed-cryo-valve.svg',
      name: 'cryo-valve-mk2.svg',
      alt: 'CryoValve Mk2 proportional aerospace propellant actuator schematic',
      title: 'CryoValve Mk2 — Proportional Feed Actuator',
      code: 'TTV-PROP-05',
      accent: '#F59E0B',
    },
  ];

  for (const m of mediaDefs) {
    const buf = makeBlueprintSvg(m.title, m.code, m.accent);
    await fileStorage.put(buf, m.key, 'image/svg+xml');
    store.mediaAssets.set(
      m.id,
      new MediaAsset({
        id: m.id,
        storageKey: m.key,
        originalName: m.name,
        mimeType: 'image/svg+xml',
        sizeBytes: buf.length,
        altText: m.alt,
        checksum: computeChecksum(buf),
        uploadedBy: adminUser.id,
        createdAt: now,
      })
    );
  }

  // 5. Domains
  const domains: DomainCategory[] = [
    {
      id: 'dom-aerospace',
      slug: 'aerospace-systems',
      name: 'Aerospace Systems',
      description: 'High-altitude telemetry payloads, carbon-composite airframes, and stratospheric flight instrumentation.',
      sortOrder: 1,
      isActive: true,
    },
    {
      id: 'dom-drones',
      slug: 'autonomous-drones',
      name: 'Autonomous Drones',
      description: 'Multi-rotor and VTOL unmanned aerial systems engineered for BVLOS inspection, mapping, and emergency response.',
      sortOrder: 2,
      isActive: true,
    },
    {
      id: 'dom-avionics',
      slug: 'embedded-avionics',
      name: 'Embedded Avionics',
      description: 'Triple-redundant sensor fusion, deterministic flight control firmware, and encrypted RF telemetry stacks.',
      sortOrder: 3,
      isActive: true,
    },
    {
      id: 'dom-propulsion',
      slug: 'thermal-propulsion',
      name: 'Propulsion & Power',
      description: 'High-efficiency brushless propulsion drives, smart ESC telemetry, and hybrid energy architectures.',
      sortOrder: 4,
      isActive: true,
    },
  ];
  for (const d of domains) {
    store.domains.set(d.id, d);
  }

  // 6. Core CMS ContentItems (homepage, navigation, about, aerospace, drones, domains)
  const cmsSeed: ContentItem[] = [
    new ContentItem({
      id: 'cnt-home-01',
      type: 'homepage',
      slug: 'home',
      title: 'Engineering Beyond Boundaries',
      summary: 'Next-generation aerospace architectures, autonomous UAV platforms, and deterministic avionics systems.',
      body: {
        heroEyebrow: 'TECHTOVATE AEROSPACE & AUTONOMOUS SYSTEMS',
        heroHeadline: 'Engineering Systems That Fly Further, Think Faster, and Never Compromise Safety.',
        heroSubheadline:
          'TechToVate designs, validates, and deploys mission-grade unmanned aerial vehicles, triple-redundant avionics, and stratospheric telemetry payloads.',
        primaryCta: { label: 'Launch Drone Configurator', to: '/drones#configurator' },
        secondaryCta: { label: 'Explore Engineering Portfolio', to: '/projects' },
        metrics: [
          { label: 'Flight Test Hours', value: '14,200+' },
          { label: 'Active UAV Platforms', value: '6 Classes' },
          { label: 'Avionics Redundancy', value: 'Triple TMR' },
          { label: 'Peer-Reviewed Papers', value: '18' },
        ],
        pillars: [
          {
            title: 'Aerospace-Grade Rigor',
            description: 'Every airframe, actuator, and avionics board undergoes deterministic hardware-in-the-loop verification.',
          },
          {
            title: 'Modular Payload Integration',
            description: 'Standardized quick-release mechanical bays and CAN-FD / Ethernet telemetry buses across platforms.',
          },
          {
            title: 'Conceptual Build Validation',
            description: 'Server-evaluated mass, power, and mount compatibility checks before engineering sign-off.',
          },
        ],
      },
      status: 'published',
      createdBy: adminUser.id,
      updatedBy: adminUser.id,
      publishedAt: now,
      version: 1,
      createdAt: now,
      updatedAt: now,
      mediaLinks: [{ mediaId: 'media-resqdrone', role: 'hero', sortOrder: 0 }],
    }),
    new ContentItem({
      id: 'cnt-nav-01',
      type: 'navigation',
      slug: 'main-nav',
      title: 'Primary Platform Navigation',
      summary: 'Header and footer navigation structure',
      body: {
        headerLinks: [
          { label: 'Technologies', path: '/technologies' },
          { label: 'Aerospace', path: '/aerospace' },
          { label: 'Drones', path: '/drones' },
          { label: 'Projects', path: '/projects' },
          { label: 'Products', path: '/products' },
          { label: 'Research', path: '/research' },
          { label: 'About', path: '/about' },
          { label: 'Contact', path: '/contact' },
        ],
        footerNote: 'TechToVate Aerospace & Autonomous Engineering Lab • Revision 1.0 • Advisory Configurator Mode',
      },
      status: 'published',
      createdBy: adminUser.id,
      updatedBy: adminUser.id,
      publishedAt: now,
      version: 1,
      createdAt: now,
      updatedAt: now,
    }),
    new ContentItem({
      id: 'cnt-aerospace-01',
      type: 'aerospace',
      slug: 'aerospace-division',
      title: 'Aerospace Systems & Stratospheric Instrumentation',
      summary: 'High-altitude telemetry relays, composite structures, and propulsion instrumentation built for extreme envelopes.',
      body: {
        divisionCode: 'DIV-AERO-01',
        mission: 'Delivering resilient telemetry, propulsion control, and structural airframe engineering for sub-orbital and stratospheric missions.',
        capabilities: [
          'Carbon-epoxy monocoque airframe fabrication & thermal vacuum validation',
          'BVLOS directional Ku/S-band RF link pods with adaptive beamforming',
          'Cryogenic & high-pressure proportional flow control valves',
          'Hardware-in-the-loop (HIL) attitude & fault-injection test benches',
        ],
        environmentalSpecs: {
          operatingTempRange: '-55°C to +70°C',
          altitudeCeiling: '24,000 m MSL',
          vibrationStandard: 'MIL-STD-810H Profile',
          ingressProtection: 'IP67 Sealed Avionics',
        },
      },
      status: 'published',
      createdBy: adminUser.id,
      updatedBy: adminUser.id,
      publishedAt: now,
      version: 1,
      createdAt: now,
      updatedAt: now,
      mediaLinks: [{ mediaId: 'media-stratos', role: 'hero', sortOrder: 0 }],
    }),
    new ContentItem({
      id: 'cnt-drones-01',
      type: 'drones',
      slug: 'drone-division',
      title: 'Autonomous Drones & Modular UAV Architecture',
      summary: 'Purpose-built multirotor, VTOL, and fixed-wing autonomous platforms paired with a deterministic compatibility configurator.',
      body: {
        divisionCode: 'DIV-UAV-02',
        overview:
          'TechToVate UAV platforms combine lightweight carbon airframes, triple-redundant Aegis flight controllers, and field-swappable sensor bays.',
        safetyBoundary:
          'The interactive Drone Configurator performs conceptual mass, power, propulsion, and mount checks only. Conceptual configurations are advisory and are never certified flight-safe without formal engineering sign-off.',
        missionProfiles: [
          { name: 'Search & Rescue (SAR)', endurance: '48 min', payload: 'Thermal + Optical Gimbal' },
          { name: 'Corridor LiDAR Mapping', endurance: '75 min (VTOL)', payload: 'Solid-State LiDAR + RTK' },
          { name: 'Offshore Asset Inspection', endurance: '42 min', payload: 'Zoom EO/IR + Ultrasonic' },
        ],
      },
      status: 'published',
      createdBy: adminUser.id,
      updatedBy: adminUser.id,
      publishedAt: now,
      version: 1,
      createdAt: now,
      updatedAt: now,
      mediaLinks: [{ mediaId: 'media-helios', role: 'hero', sortOrder: 0 }],
    }),
    new ContentItem({
      id: 'cnt-about-01',
      type: 'about',
      slug: 'company-overview',
      title: 'About TechToVate Engineering',
      summary: 'Founded to bridge fundamental aerospace research and field-hardened autonomous robotics.',
      body: {
        foundedYear: 2023,
        headquarters: 'Bengaluru Aerospace Technology Park, India',
        missionStatement:
          'We engineer transparent, deterministic, and fault-tolerant aerospace and drone systems with rigorous verification at every layer.',
        leadership: [
          { name: 'Dr. Aarav Mehta', role: 'Chief Systems Architect', focus: 'Flight Control & Redundant Avionics' },
          { name: 'Elena Vance', role: 'VP of Flight Safety & Verification', focus: 'HIL Simulation & Regulatory Compliance' },
          { name: 'Devansh Khanna', role: 'Head of Autonomous Platforms', focus: 'VTOL Aerodynamics & Sensor Fusion' },
        ],
        contactInfo: {
          email: 'engineering@techtovate.com',
          phone: '+91 (80) 4120-8900',
          address: 'Plot 14, Aerospace SEZ, Devanahalli, Bengaluru 562110',
          officeHours: 'Mon–Fri, 09:00–18:30 IST',
        },
      },
      status: 'published',
      createdBy: adminUser.id,
      updatedBy: adminUser.id,
      publishedAt: now,
      version: 1,
      createdAt: now,
      updatedAt: now,
    }),
    new ContentItem({
      id: 'cnt-domain-draft-01',
      type: 'domain',
      slug: 'orbital-edge-compute-draft',
      title: 'Orbital Edge Compute (Internal Draft)',
      summary: 'Radiation-tolerant FPGA vision processing unit in internal review.',
      body: { readiness: 'TRL-4', note: 'Must never appear on public endpoints.' },
      status: 'draft',
      createdBy: editorUser.id,
      updatedBy: editorUser.id,
      publishedAt: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
    }),
  ];

  for (const item of cmsSeed) {
    store.contentItems.set(item.id, item);
  }

  // 7. Projects (5 published + 1 draft)
  const projectsSeed: Project[] = [
    new Project({
      id: 'proj-resqdrone',
      type: 'project',
      slug: 'resqdrone',
      title: 'ResQDrone X4 Autonomous SAR Platform',
      summary: 'All-weather autonomous quadrotor built for rapid alpine and disaster-zone thermal victim localization.',
      body: {
        overview:
          'ResQDrone X4 integrates onboard thermal-optical fusion and GPS-denied LiDAR SLAM to navigate collapsed or smoke-obscured corridors without continuous pilot telemetry.',
        highlights: [
          '48-minute hover endurance with 1.8 kg gimbaled sensor payload',
          'Sub-30ms obstacle avoidance loop via onboard Jetson Orin NX',
          'IP55 weather-sealed carbon monocoque with heated battery bay',
        ],
      },
      status: 'published',
      createdBy: adminUser.id,
      updatedBy: adminUser.id,
      publishedAt: '2026-10-12T08:00:00.000Z',
      version: 1,
      createdAt: '2026-10-01T08:00:00.000Z',
      updatedAt: '2026-10-12T08:00:00.000Z',
      projectCode: 'TTV-UAV-01',
      stage: 'deployed',
      domainId: 'dom-drones',
      problem:
        'First responders lose critical search minutes in low-visibility alpine terrain and urban rubble where GNSS is degraded and manual FPV links drop behind structures.',
      solution:
        'Engineered a coaxial carbon quadrotor running triple-redundant IMU fusion, solid-state LiDAR odometry, and automated thermal waypoint marking over a resilient mesh link.',
      technologyStack: ['PX4 Custom Kernel', 'ROS 2 Humble', 'Solid-State LiDAR', 'Thermal LWIR', 'CAN-FD Bus'],
      specifications: {
        'Max Takeoff Weight': '6,200 g',
        'Max Payload': '2,000 g',
        'Flight Endurance': '48 min',
        'Wind Resistance': '15 m/s (54 km/h)',
        'Telemetry Range': '12 km LOS / Mesh',
        'Ingress Rating': 'IP55',
      },
      outcome: 'Deployed across 3 regional mountain rescue units; reduced sector sweep time by 62% during field trials.',
      featured: true,
      mediaLinks: [{ mediaId: 'media-resqdrone', role: 'hero', sortOrder: 0 }],
    }),
    new Project({
      id: 'proj-stratos-link',
      type: 'project',
      slug: 'stratos-link',
      title: 'StratosLink High-Altitude BVLOS Relay',
      summary: 'Lightweight stratospheric RF relay pod sustaining encrypted mesh backhaul up to 22 km altitude.',
      body: {
        overview:
          'StratosLink provides temporary wide-area communications coverage for maritime corridors and remote disaster zones from high-altitude balloon or HALE platforms.',
      },
      status: 'published',
      createdBy: adminUser.id,
      updatedBy: adminUser.id,
      publishedAt: '2026-11-04T09:30:00.000Z',
      version: 1,
      createdAt: '2026-10-20T09:30:00.000Z',
      updatedAt: '2026-11-04T09:30:00.000Z',
      projectCode: 'TTV-AERO-02',
      stage: 'field_trial',
      domainId: 'dom-aerospace',
      problem:
        'Beyond-visual-line-of-sight autonomous fleets lose command telemetry in mountainous valleys and beyond coastal horizons.',
      solution:
        'Designed a 1.4 kg actively stabilized S/Ku-band phased-array relay capsule with passive radiator thermal management for near-vacuum ambient air.',
      technologyStack: ['Phased Array RF', 'STM32H7 Redundant', 'AES-256-GCM', 'Vacuum Thermal Pipe'],
      specifications: {
        'Operating Altitude': '18,000 – 22,500 m',
        'Pod Mass': '1,420 g',
        'Downlink Throughput': '42 Mbps @ 80 km',
        'Thermal Envelope': '-60°C to +55°C',
      },
      outcome: 'Completed 4 stratospheric test flights with 99.94% packet continuity across a 95 km ground footprint.',
      featured: true,
      mediaLinks: [{ mediaId: 'media-stratos', role: 'hero', sortOrder: 0 }],
    }),
    new Project({
      id: 'proj-helios-vtol',
      type: 'project',
      slug: 'helios-hybrid-vtol',
      title: 'Helios Hybrid VTOL Mapping Airframe',
      summary: 'Vertical-takeoff fixed-wing platform delivering 85-minute autonomous corridor inspection.',
      body: {
        overview:
          'Helios combines quad-rotor vertical launch with efficient pusher-propeller forward cruise for pipeline and powerline LiDAR surveys.',
      },
      status: 'published',
      createdBy: adminUser.id,
      updatedBy: adminUser.id,
      publishedAt: '2026-11-20T12:00:00.000Z',
      version: 1,
      createdAt: '2026-11-01T12:00:00.000Z',
      updatedAt: '2026-11-20T12:00:00.000Z',
      projectCode: 'TTV-UAV-03',
      stage: 'testing',
      domainId: 'dom-drones',
      problem:
        'Standard multirotors lack the endurance for 60 km linear infrastructure corridors, while fixed-wing aircraft require runways.',
      solution:
        'Developed a 2.6 m wingspan carbon-kevlar tilt-transition VTOL with active lift-motor stowage drag reduction.',
      technologyStack: ['Tilt-Rotor Control', 'RTK GNSS', 'CAN-FD ESCs', 'Carbon-Kevlar Composite'],
      specifications: {
        Wingspan: '2,600 mm',
        'Cruise Speed': '22 m/s',
        Endurance: '85 min',
        'Payload Capacity': '1,500 g',
      },
      outcome: 'Transition envelope verified across 120 autonomous VTOL-to-cruise cycles in crosswinds up to 12 m/s.',
      featured: true,
      mediaLinks: [{ mediaId: 'media-helios', role: 'hero', sortOrder: 0 }],
    }),
    new Project({
      id: 'proj-aegis-nav',
      type: 'project',
      slug: 'aegis-nav-core',
      title: 'Aegis Nav Core Triple-Redundant Avionics',
      summary: 'Deterministic triple-IMU flight computer with hardware voting and isolated power rails.',
      body: {
        overview:
          'Aegis Nav Core prevents single-sensor or power-bus faults from causing attitude divergence in critical unmanned missions.',
      },
      status: 'published',
      createdBy: adminUser.id,
      updatedBy: adminUser.id,
      publishedAt: '2026-09-18T10:00:00.000Z',
      version: 1,
      createdAt: '2026-09-01T10:00:00.000Z',
      updatedAt: '2026-09-18T10:00:00.000Z',
      projectCode: 'TTV-AVN-04',
      stage: 'deployed',
      domainId: 'dom-avionics',
      problem:
        'Commercial off-the-shelf flight controllers frequently share a single I2C/SPI power regulator across primary IMUs, creating common-mode failure risk.',
      solution:
        'Architected 3 thermally isolated IMU islands, dual-redundant CAN-FD telemetry buses, and hardware watchdog failover in <2 ms.',
      technologyStack: ['Dual Cortex-M7', 'TMR Sensor Voting', 'FreeRTOS', 'Dual CAN-FD'],
      specifications: {
        Dimensions: '68 x 44 x 16 mm',
        Mass: '58 g',
        'Control Loop Rate': '2,000 Hz',
        'Redundant IMUs': '3x Temperature-Stabilized',
      },
      outcome: 'Standardized across all TechToVate production UAV frames with zero avionics-induced flight aborts.',
      featured: true,
      mediaLinks: [{ mediaId: 'media-aegis', role: 'hero', sortOrder: 0 }],
    }),
    new Project({
      id: 'proj-cryo-valve',
      type: 'project',
      slug: 'cryo-valve-mk2',
      title: 'CryoValve Mk2 Proportional Propellant Actuator',
      summary: 'Closed-loop cryogenic flow control valve engineered for sub-scale liquid propulsion test stands.',
      body: {
        overview:
          'CryoValve Mk2 provides millisecond-accurate throttling response under cryogenic liquid oxygen thermal gradients.',
      },
      status: 'published',
      createdBy: adminUser.id,
      updatedBy: adminUser.id,
      publishedAt: '2026-12-01T14:00:00.000Z',
      version: 1,
      createdAt: '2026-11-15T14:00:00.000Z',
      updatedAt: '2026-12-01T14:00:00.000Z',
      projectCode: 'TTV-PROP-05',
      stage: 'prototype',
      domainId: 'dom-propulsion',
      problem:
        'Off-the-shelf industrial cryogenic valves exhibit seal hysteresis and slow slew rates during rapid thrust-vectoring throttle profiles.',
      solution:
        'Machined a titanium-Inconel flex-seal body coupled with an isolated resolver-feedback brushless servo actuator.',
      technologyStack: ['Inconel 718', 'Resolver FOC', 'Cryo-Seal PTFE', 'High-Speed DAQ'],
      specifications: {
        'Operating Pressure': '0 – 120 bar',
        'Fluid Temp': '-196°C to +40°C',
        'Step Response (10-90%)': '18 ms',
      },
      outcome: 'Passed 500-cycle LN2 cold-flow bench qualification with <0.4% repeatability error.',
      featured: false,
      mediaLinks: [{ mediaId: 'media-cryo', role: 'hero', sortOrder: 0 }],
    }),
    new Project({
      id: 'proj-draft-hidden',
      type: 'project',
      slug: 'internal-swarm-protocol-draft',
      title: 'Swarm Mesh v4 Protocol (Internal Draft)',
      summary: 'Internal draft project that must remain hidden from public APIs.',
      body: { overview: 'Draft architecture pending review.' },
      status: 'draft',
      createdBy: editorUser.id,
      updatedBy: editorUser.id,
      publishedAt: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
      projectCode: 'TTV-UAV-99',
      stage: 'concept',
      domainId: 'dom-drones',
      problem: 'Multi-agent deconfliction in cluttered environments.',
      solution: 'Decentralized UWB + optical flow consensus.',
      technologyStack: ['UWB', 'Rust Embedded'],
      specifications: null,
      outcome: null,
      featured: false,
    }),
  ];

  for (const p of projectsSeed) {
    store.projects.set(p.id, p);
  }

  // 8. Products (4 published + 1 draft)
  const productsSeed: Product[] = [
    new Product({
      id: 'prod-resq-frame',
      type: 'product',
      slug: 'resqdrone-x4-airframe',
      title: 'ResQDrone X4 Carbon Airframe Kit',
      summary: 'Folding 680mm aerospace-grade carbon quadrotor chassis with vibration-isolated quick-release payload bay.',
      body: {
        description:
          'Engineered from autoclave-cured Toray T800 carbon weave with CNC 7075-T6 aluminum motor mounts and integrated power distribution bus.',
        specs: {
          Wheelbase: '680 mm',
          EmptyWeight: '1,450 g',
          MaxPayload: '2,200 g',
          MountInterface: 'TTV-QR-60 / Pixhawk Rails',
        },
      },
      status: 'published',
      createdBy: adminUser.id,
      updatedBy: adminUser.id,
      publishedAt: now,
      version: 1,
      createdAt: now,
      updatedAt: now,
      sku: 'TTV-FRM-X400',
      availability: 'In Stock',
      priceLabel: '$3,450',
      featured: true,
      mediaLinks: [{ mediaId: 'media-resqdrone', role: 'thumbnail', sortOrder: 0 }],
    }),
    new Product({
      id: 'prod-aegis-fc',
      type: 'product',
      slug: 'aegis-fc-v3',
      title: 'Aegis FC-v3 Triple-Redundant Autopilot',
      summary: 'Industrial flight controller with 3x isolated IMUs, dual CAN-FD, and deterministic safety co-processor.',
      body: {
        description:
          'Built for high-reliability commercial and research UAV platforms requiring hardware sensor voting and full blackbox telemetry.',
        specs: {
          Processor: 'Dual STM32H753 + Safety M4',
          PowerInput: 'Dual Redundant 10–52V',
          Mass: '58 g',
          Interfaces: '2x CAN-FD, 5x UART, Ethernet',
        },
      },
      status: 'published',
      createdBy: adminUser.id,
      updatedBy: adminUser.id,
      publishedAt: now,
      version: 1,
      createdAt: now,
      updatedAt: now,
      sku: 'TTV-AVN-FC30',
      availability: 'In Stock',
      priceLabel: '$1,290',
      featured: true,
      mediaLinks: [{ mediaId: 'media-aegis', role: 'thumbnail', sortOrder: 0 }],
    }),
    new Product({
      id: 'prod-vectra-esc',
      type: 'product',
      slug: 'vectra-dual-esc-80a',
      title: 'Vectra 80A Smart Telemetry ESC',
      summary: 'High-voltage 6S–12S FOC electronic speed controller with real-time RPM, current, and MOSFET thermal telemetry.',
      body: {
        description:
          'Field-oriented control reduces acoustic signature by 7 dB while increasing hover efficiency up to 11% on large carbon propellers.',
        specs: {
          VoltageRange: '6S – 12S LiPo (22–52V)',
          ContinuousCurrent: '80 A (100 A Burst)',
          Protocol: 'DroneCAN / DShot1200',
        },
      },
      status: 'published',
      createdBy: adminUser.id,
      updatedBy: adminUser.id,
      publishedAt: now,
      version: 1,
      createdAt: now,
      updatedAt: now,
      sku: 'TTV-PRP-ESC80',
      availability: 'Lead Time 2 Weeks',
      priceLabel: '$420',
      featured: true,
      mediaLinks: [{ mediaId: 'media-cryo', role: 'thumbnail', sortOrder: 0 }],
    }),
    new Product({
      id: 'prod-lidar-mapper',
      type: 'product',
      slug: 'lidar-mapper-pro-payload',
      title: 'AeroScan Solid-State LiDAR Mapping Pod',
      summary: 'Survey-grade 300m solid-state LiDAR + 24MP global shutter photogrammetry pod with TTV-QR-60 quick mount.',
      body: {
        description:
          'Plug-and-play mapping payload featuring integrated IMU-PPK synchronization and zero-calibration mechanical quick-lock.',
        specs: {
          Mass: '920 g',
          PowerDraw: '24 W nominal',
          PointRate: '640,000 pts/sec',
          Mount: 'TTV-QR-60',
        },
      },
      status: 'published',
      createdBy: adminUser.id,
      updatedBy: adminUser.id,
      publishedAt: now,
      version: 1,
      createdAt: now,
      updatedAt: now,
      sku: 'TTV-PLD-LDR2',
      availability: 'Custom Order',
      priceLabel: 'Request Quote',
      featured: false,
      mediaLinks: [{ mediaId: 'media-stratos', role: 'thumbnail', sortOrder: 0 }],
    }),
    new Product({
      id: 'prod-draft-hidden',
      type: 'product',
      slug: 'hydrogen-fuelcell-pack-draft',
      title: 'H2PEM-1200 Fuel Cell Module (Draft)',
      summary: 'Unpublished prototype product entry.',
      body: { description: 'Pending thermal validation.' },
      status: 'draft',
      createdBy: editorUser.id,
      updatedBy: editorUser.id,
      publishedAt: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
      sku: 'TTV-PWR-H200',
      availability: 'Internal',
      priceLabel: null,
      featured: false,
    }),
  ];

  for (const prod of productsSeed) {
    store.products.set(prod.id, prod);
  }

  // 9. Research Articles (4 published + 1 in_review)
  const researchSeed: ResearchArticle[] = [
    new ResearchArticle({
      id: 'res-wind-gust',
      type: 'research',
      slug: 'adaptive-pid-wind-gust-rejection',
      title: 'Adaptive L1-Augmented Attitude Control for Urban Canyon Wind-Gust Rejection',
      summary: 'Empirical flight validation of disturbance-observer attitude loops on mid-weight rescue quadrotors.',
      body: {
        sections: [
          {
            heading: '1. Introduction',
            content:
              'Urban and alpine search-and-rescue rotorcraft encounter sharp shear gusts exceeding 14 m/s near vertical terrain. Classical cascaded PID controllers suffer phase lag when compensating sudden aerodynamic moments.',
          },
          {
            heading: '2. Control Architecture',
            content:
              'By augmenting the rate controller with an L1 adaptive disturbance estimator running at 2 kHz on Aegis Nav Core, unmodeled torque impulses are rejected within 28 ms without exciting structural frame modes.',
          },
          {
            heading: '3. Flight Results',
            content:
              'Across 64 controlled wind-wall sorties, RMS roll tracking error dropped by 54% compared to baseline tuned PID.',
          },
        ],
      },
      status: 'published',
      createdBy: adminUser.id,
      updatedBy: adminUser.id,
      publishedAt: '2026-10-25T10:00:00.000Z',
      version: 1,
      createdAt: '2026-10-15T10:00:00.000Z',
      updatedAt: '2026-10-25T10:00:00.000Z',
      abstract:
        'We present an L1-adaptive disturbance rejection layer integrated atop a cascaded 2 kHz rotorcraft attitude loop, reducing RMS tracking error by 54% under 14 m/s lateral shear gusts.',
      authors: ['Dr. Aarav Mehta', 'Devansh Khanna'],
      tags: ['flight-control', 'adaptive-control', 'uav', 'wind-rejection'],
      publishedOn: '2026-10-25',
    }),
    new ResearchArticle({
      id: 'res-fault-tolerant',
      type: 'research',
      slug: 'fault-tolerant-hexacopter-allocation',
      title: 'Real-Time Control Allocation Under Single-Rotor Loss in Heavy-Lift Hexacopters',
      summary: 'Deterministic pseudo-inverse reallocation preserving yaw authority and safe emergency descent.',
      body: {
        sections: [
          {
            heading: '1. Problem Formulation',
            content:
              'Loss of propulsion on one arm of a heavy-lift multirotor induces severe roll/pitch coupling. Rapid motor fault detection via ESC telemetry enables immediate mixer reconfiguration.',
          },
          {
            heading: '2. Allocation Strategy',
            content:
              'Using DroneCAN RPM feedback, Aegis firmware isolates a stalled rotor in under 15 ms and transitions to prioritized pitch-roll stabilization with relaxed yaw tracking.',
          },
        ],
      },
      status: 'published',
      createdBy: adminUser.id,
      updatedBy: adminUser.id,
      publishedAt: '2026-11-12T10:00:00.000Z',
      version: 1,
      createdAt: '2026-11-01T10:00:00.000Z',
      updatedAt: '2026-11-12T10:00:00.000Z',
      abstract:
        'A deterministic control-allocation scheme leveraging sub-15ms DroneCAN ESC RPM telemetry to sustain controlled hover and landing after single-rotor propulsion failure.',
      authors: ['Elena Vance', 'Dr. Aarav Mehta'],
      tags: ['fault-tolerance', 'avionics', 'propulsion', 'safety'],
      publishedOn: '2026-11-12',
    }),
    new ResearchArticle({
      id: 'res-lidar-slam',
      type: 'research',
      slug: 'solid-state-lidar-slam-gps-denied',
      title: 'Tightly Coupled Solid-State LiDAR-Inertial Odometry for GPS-Denied Tunnel Inspection',
      summary: 'Sub-decimeter drift performance over 1.2 km subterranean trajectories on embedded ARM compute.',
      body: {
        sections: [
          {
            heading: '1. Sensor Synchronization',
            content:
              'Hardware PPS pulse alignment between our solid-state LiDAR and triple-IMU island eliminates timestamp skew during agile maneuvers.',
          },
          {
            heading: '2. Degeneracy Mitigation',
            content:
              'Eigenvalue-aware scan matching prevents longitudinal slip in featureless concrete tunnels by weighting IMU pre-integration covariances.',
          },
        ],
      },
      status: 'published',
      createdBy: adminUser.id,
      updatedBy: adminUser.id,
      publishedAt: '2026-11-29T10:00:00.000Z',
      version: 1,
      createdAt: '2026-11-18T10:00:00.000Z',
      updatedAt: '2026-11-29T10:00:00.000Z',
      abstract:
        'We benchmark tightly coupled LiDAR-inertial odometry using hardware-synchronized IMUs, achieving <0.18% loop-closure drift across 1.2 km subterranean flights.',
      authors: ['Devansh Khanna', 'Rohan Kulkarni'],
      tags: ['slam', 'lidar', 'gps-denied', 'autonomy'],
      publishedOn: '2026-11-29',
    }),
    new ResearchArticle({
      id: 'res-vtol-transition',
      type: 'research',
      slug: 'vtol-transition-aerodynamics',
      title: 'Transient Aerodynamic Modeling During Tilt-Rotor VTOL Forward Transition',
      summary: 'CFD-calibrated wing-wake interaction models reducing altitude loss during hover-to-cruise handover.',
      body: {
        sections: [
          {
            heading: '1. Transition Corridor',
            content:
              'During tilt transition between 8 m/s and 16 m/s airspeed, rotor wake impingement alters wing root stall angle. Gain-scheduled pitch feed-forward maintains altitude within ±0.4 m.',
          },
        ],
      },
      status: 'published',
      createdBy: adminUser.id,
      updatedBy: adminUser.id,
      publishedAt: '2026-12-08T10:00:00.000Z',
      version: 1,
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-08T10:00:00.000Z',
      abstract:
        'A gain-scheduled transition controller informed by rotor-wing wake CFD reduces altitude excursion during VTOL hover-to-cruise handover to ±0.4 meters.',
      authors: ['Devansh Khanna', 'Elena Vance'],
      tags: ['vtol', 'aerodynamics', 'cfd'],
      publishedOn: '2026-12-08',
    }),
    new ResearchArticle({
      id: 'res-in-review-01',
      type: 'research',
      slug: 'cryo-actuator-hysteresis-compensation',
      title: 'Cryogenic Propellant Valve Thermal Hysteresis Compensation (Pending Review)',
      summary: 'Submitted for reviewer verification.',
      body: { sections: [{ heading: 'Draft', content: 'Awaiting Flight Safety Reviewer approval.' }] },
      status: 'in_review',
      createdBy: editorUser.id,
      updatedBy: editorUser.id,
      publishedAt: null,
      version: 2,
      createdAt: now,
      updatedAt: now,
      abstract:
        'Compensation model for PTFE cryogenic valve seal friction variations between 77 K and 290 K under closed-loop pressure feedback.',
      authors: ['Devansh Khanna'],
      tags: ['propulsion', 'cryogenics'],
      publishedOn: null,
    }),
  ];

  for (const r of researchSeed) {
    store.research.set(r.id, r);
  }

  // 10. Drone Configurator Options (Page 23)
  const options: ConfigOption[] = [
    // Platforms
    {
      id: 'opt-plat-quad',
      category: 'platform',
      code: 'PLAT-MULTI-SAR',
      label: 'Multirotor SAR / Inspection Platform',
      specs: { archetype: 'multirotor', maxPayloadGrams: 2500, maxTakeoffGrams: 7500, description: 'Agile hover & precision obstacle avoidance' },
      active: true,
      createdAt: now,
    },
    {
      id: 'opt-plat-heavy',
      category: 'platform',
      code: 'PLAT-HEXA-HEAVY',
      label: 'Heavy-Lift Hexacopter Platform',
      specs: { archetype: 'heavy_multirotor', maxPayloadGrams: 6000, maxTakeoffGrams: 16500, description: 'Redundant 6-rotor cargo & LiDAR carrier' },
      active: true,
      createdAt: now,
    },
    {
      id: 'opt-plat-vtol',
      category: 'platform',
      code: 'PLAT-VTOL-FIXED',
      label: 'Hybrid VTOL Fixed-Wing Platform',
      specs: { archetype: 'vtol', maxPayloadGrams: 1600, maxTakeoffGrams: 8200, description: 'Long-range 80+ min corridor mapping' },
      active: true,
      createdAt: now,
    },
    // Frames
    {
      id: 'opt-frame-x4',
      category: 'frame',
      code: 'FRM-X4-680',
      label: 'ResQ X4 680mm Carbon Quad Frame',
      specs: {
        compatibleArchetypes: ['multirotor'],
        emptyMassGrams: 1450,
        maxPayloadGrams: 2200,
        maxTakeoffGrams: 6800,
        maxPropInch: 18,
        allowedMotorCount: 4,
        mountPattern: 'TTV-QR-60',
        supportedMounts: ['TTV-QR-60', 'PIX-RAIL'],
      },
      active: true,
      createdAt: now,
    },
    {
      id: 'opt-frame-h6',
      category: 'frame',
      code: 'FRM-H6-1100',
      label: 'Atlas H6 1100mm Heavy Hexa Frame',
      specs: {
        compatibleArchetypes: ['heavy_multirotor', 'multirotor'],
        emptyMassGrams: 3100,
        maxPayloadGrams: 5800,
        maxTakeoffGrams: 15500,
        maxPropInch: 24,
        allowedMotorCount: 6,
        mountPattern: 'TTV-QR-120',
        supportedMounts: ['TTV-QR-120', 'TTV-QR-60', 'PIX-RAIL'],
      },
      active: true,
      createdAt: now,
    },
    {
      id: 'opt-frame-helios',
      category: 'frame',
      code: 'FRM-VTOL-2600',
      label: 'Helios 2.6m Carbon-Kevlar VTOL Airframe',
      specs: {
        compatibleArchetypes: ['vtol'],
        emptyMassGrams: 2900,
        maxPayloadGrams: 1500,
        maxTakeoffGrams: 8000,
        maxPropInch: 16,
        allowedMotorCount: 5,
        mountPattern: 'NOSE-BAY-STD',
        supportedMounts: ['NOSE-BAY-STD', 'TTV-QR-60'],
      },
      active: true,
      createdAt: now,
    },
    // Propulsion
    {
      id: 'opt-prop-400kv',
      category: 'propulsion',
      code: 'PRP-400KV-60A',
      label: 'TTV-5010 380KV + Vectra 60A ESC Pack',
      specs: {
        compatibleArchetypes: ['multirotor', 'vtol'],
        motorKv: 380,
        minPropInch: 15,
        maxPropInch: 18,
        escRatingA: 60,
        minVoltageV: 21,
        maxVoltageV: 52,
        nominalVoltageV: 22.2,
        peakCurrentA: 44,
        nominalHoverWatts: 240,
        massGrams: 880,
      },
      active: true,
      createdAt: now,
    },
    {
      id: 'opt-prop-180kv',
      category: 'propulsion',
      code: 'PRP-180KV-100A',
      label: 'TTV-8118 180KV Heavy + Vectra 100A ESC Pack',
      specs: {
        compatibleArchetypes: ['heavy_multirotor'],
        motorKv: 180,
        minPropInch: 20,
        maxPropInch: 24,
        escRatingA: 100,
        minVoltageV: 38,
        maxVoltageV: 56,
        nominalVoltageV: 44.4,
        peakCurrentA: 72,
        nominalHoverWatts: 540,
        massGrams: 2150,
      },
      active: true,
      createdAt: now,
    },
    {
      id: 'opt-prop-950kv',
      category: 'propulsion',
      code: 'PRP-950KV-35A',
      label: 'Sprint 950KV High-RPM + 35A Compact ESC',
      specs: {
        compatibleArchetypes: ['multirotor'],
        motorKv: 950,
        minPropInch: 10,
        maxPropInch: 13,
        escRatingA: 35,
        minVoltageV: 14,
        maxVoltageV: 26,
        nominalVoltageV: 22.2,
        peakCurrentA: 38,
        nominalHoverWatts: 210,
        massGrams: 490,
      },
      active: true,
      createdAt: now,
    },
    // Payloads
    {
      id: 'opt-pay-thermal',
      category: 'payload',
      code: 'PLD-EOIR-SAR',
      label: 'Dual EO/IR Thermal Search Gimbal (640px)',
      specs: { massGrams: 520, powerDrawW: 14, mountInterface: 'TTV-QR-60', dataBus: 'Ethernet' },
      active: true,
      createdAt: now,
    },
    {
      id: 'opt-pay-lidar',
      category: 'payload',
      code: 'PLD-LIDAR-PRO',
      label: 'AeroScan Solid-State LiDAR + 24MP Mapper',
      specs: { massGrams: 920, powerDrawW: 24, mountInterface: 'TTV-QR-60', dataBus: 'Ethernet / PPS' },
      active: true,
      createdAt: now,
    },
    {
      id: 'opt-pay-winch',
      category: 'payload',
      code: 'PLD-CARGO-WINCH',
      label: 'Heavy Emergency Drop & Winch Pod (3.2 kg)',
      specs: { massGrams: 3200, powerDrawW: 48, mountInterface: 'TTV-QR-120', dataBus: 'CAN-FD' },
      active: true,
      createdAt: now,
    },
    {
      id: 'opt-pay-relay',
      category: 'payload',
      code: 'PLD-RF-RELAY',
      label: 'StratosLink Tactical Mesh Relay Pod',
      specs: { massGrams: 640, powerDrawW: 18, mountInterface: 'NOSE-BAY-STD', dataBus: 'UART / Ethernet' },
      active: true,
      createdAt: now,
    },
    // Electronics
    {
      id: 'opt-elec-aegis',
      category: 'electronics',
      code: 'ELC-AEGIS-FC3',
      label: 'Aegis FC-v3 Triple-Redundant Autopilot',
      specs: { subtype: 'flight_controller', massGrams: 58, powerDrawW: 5, redundancy: 'Triple TMR' },
      active: true,
      createdAt: now,
    },
    {
      id: 'opt-elec-bat6s',
      category: 'electronics',
      code: 'ELC-BAT-6S16',
      label: 'Smart Li-Ion 6S 16Ah Pack (22.2V / 355Wh)',
      specs: { subtype: 'battery', cells: 6, nominalVoltageV: 22.2, capacityWh: 355, massGrams: 1650, powerDrawW: 0 },
      active: true,
      createdAt: now,
    },
    {
      id: 'opt-elec-bat12s',
      category: 'electronics',
      code: 'ELC-BAT-12S22',
      label: 'High-Density 12S 22Ah Pack (44.4V / 976Wh)',
      specs: { subtype: 'battery', cells: 12, nominalVoltageV: 44.4, capacityWh: 976, massGrams: 3900, powerDrawW: 0 },
      active: true,
      createdAt: now,
    },
    {
      id: 'opt-elec-rtk',
      category: 'electronics',
      code: 'ELC-RTK-MESH',
      label: 'Dual-Antenna RTK GNSS + AES-256 Telemetry Radio',
      specs: { subtype: 'telemetry_gps', massGrams: 135, powerDrawW: 6 },
      active: true,
      createdAt: now,
    },
  ];
  for (const o of options) {
    store.configOptions.set(o.id, o);
  }

  // 11. Stored Compatibility Rules
  const rules: CompatibilityRuleRecord[] = [
    {
      id: 'rule-vtol-winch',
      sourceOptionId: 'opt-frame-helios',
      targetOptionId: 'opt-pay-winch',
      ruleType: 'incompatible_pair',
      expression: { reason: 'Center-of-gravity shift exceeds VTOL pitch authority' },
      severity: 'BLOCK',
      message: 'Cargo Winch Pod cannot be mounted on Helios VTOL due to center-of-gravity envelope limits.',
    },
    {
      id: 'rule-lidar-rtk-advisory',
      sourceOptionId: 'opt-pay-lidar',
      targetOptionId: 'opt-elec-aegis',
      ruleType: 'advisory_note',
      expression: { note: 'Enable PPS hardware trigger on Aegis AUX4' },
      severity: 'PASS',
      message: 'AeroScan LiDAR PPS hardware sync natively supported on Aegis FC-v3 AUX4.',
    },
  ];
  for (const r of rules) {
    store.compatibilityRules.set(r.id, r);
  }

  // 12. Sample Enquiry, Outbox & Audit
  const sampleEnquiry = new Enquiry({
    id: 'enq-seed-01',
    reference: 'TTV-ENQ-2601',
    name: 'Karan Verma',
    email: 'k.verma@alpine-rescue.org',
    organization: 'Himalayan Rescue Consortium',
    subject: 'ResQDrone X4 Winter Field Evaluation',
    message: 'Requesting technical datasheet and cold-weather battery test envelope for two ResQDrone X4 units.',
    status: 'reviewed',
    sourcePath: '/projects/resqdrone',
    assignedTo: reviewerUser.id,
    createdAt: '2026-12-10T09:15:00.000Z',
    reviewedAt: '2026-12-11T11:30:00.000Z',
  });
  store.enquiries.set(sampleEnquiry.id, sampleEnquiry);

  store.outboxEvents.set(
    'out-seed-01',
    new OutboxEvent({
      id: 'out-seed-01',
      eventType: 'EnquiryCreated',
      payload: { enquiryId: sampleEnquiry.id, reference: sampleEnquiry.reference, subject: sampleEnquiry.subject },
      status: 'sent',
      attempts: 1,
      maxAttempts: 8,
      nextAttemptAt: '2026-12-10T09:15:00.000Z',
      idempotencyKey: `enq:${sampleEnquiry.id}`,
      messageId: 'msg_seed_0001',
      createdAt: '2026-12-10T09:15:00.000Z',
      updatedAt: '2026-12-10T09:15:02.000Z',
    })
  );

  store.auditEvents.push(
    new AuditEvent({
      id: crypto.randomUUID(),
      actorId: adminUser.id,
      action: 'SYSTEM_SEED',
      entityType: 'platform',
      entityId: 'techtovate-core',
      afterData: { mode: 'in-memory', version: '1.0.0' },
      requestId: 'req-bootstrap',
      ipHash: null,
      createdAt: now,
    })
  );
}
