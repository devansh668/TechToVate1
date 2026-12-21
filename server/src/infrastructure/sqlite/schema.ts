import { type ContentType } from '../../domain/types.js';

export interface Migration {
  version: string;
  name: string;
  sql: string;
}

/**
 * Ordered, versioned, idempotent SQLite migrations aligned with ERD A & B (Pages 10-11),
 * Database Dictionary & Constraint Policy (Page 19), and Outbox Architecture (Page 22).
 */
export const SQLITE_MIGRATIONS: Migration[] = [
  {
    version: '001',
    name: 'initial_schema_identity_content_media_domain_ops',
    sql: `
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        display_name TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('active', 'disabled')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_users_status ON users(status);

      CREATE TABLE IF NOT EXISTS roles (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE COLLATE NOCASE,
        description TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS permissions (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        description TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_roles (
        user_id TEXT NOT NULL,
        role_id TEXT NOT NULL,
        assigned_at TEXT NOT NULL,
        assigned_by TEXT,
        PRIMARY KEY (user_id, role_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
        FOREIGN KEY (assigned_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS role_permissions (
        role_id TEXT NOT NULL,
        permission_id TEXT NOT NULL,
        PRIMARY KEY (role_id, permission_id),
        FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
        FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS content_items (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL CHECK (type IN ('homepage','domain','aerospace','drones','project','product','research','about','navigation')),
        slug TEXT NOT NULL,
        title TEXT NOT NULL,
        summary TEXT,
        body_json TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('draft','in_review','published','archived','deleted')),
        reviewer_note TEXT,
        created_by TEXT NOT NULL,
        updated_by TEXT NOT NULL,
        published_at TEXT,
        version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (type, slug),
        FOREIGN KEY (created_by) REFERENCES users(id),
        FOREIGN KEY (updated_by) REFERENCES users(id)
      );
      CREATE INDEX IF NOT EXISTS idx_content_type_status_pub ON content_items(type, status, published_at);
      CREATE INDEX IF NOT EXISTS idx_content_updated ON content_items(updated_at);

      CREATE TABLE IF NOT EXISTS media_assets (
        id TEXT PRIMARY KEY,
        storage_key TEXT NOT NULL UNIQUE,
        original_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
        alt_text TEXT,
        checksum TEXT NOT NULL,
        uploaded_by TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (uploaded_by) REFERENCES users(id)
      );
      CREATE INDEX IF NOT EXISTS idx_media_checksum ON media_assets(checksum);

      CREATE TABLE IF NOT EXISTS content_media (
        content_id TEXT NOT NULL,
        media_id TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('hero','gallery','thumbnail','diagram','datasheet')),
        sort_order INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (content_id, media_id, role),
        FOREIGN KEY (content_id) REFERENCES content_items(id) ON DELETE CASCADE,
        FOREIGN KEY (media_id) REFERENCES media_assets(id) ON DELETE RESTRICT
      );
      CREATE INDEX IF NOT EXISTS idx_content_media_media ON content_media(media_id);

      CREATE TABLE IF NOT EXISTS domains (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        description TEXT,
        sort_order INTEGER NOT NULL DEFAULT 1,
        is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))
      );
      CREATE INDEX IF NOT EXISTS idx_domains_order ON domains(is_active, sort_order);

      CREATE TABLE IF NOT EXISTS projects (
        content_id TEXT PRIMARY KEY,
        project_code TEXT NOT NULL UNIQUE,
        domain_id TEXT NOT NULL,
        stage TEXT NOT NULL CHECK (stage IN ('concept','prototype','testing','field_trial','deployed')),
        problem TEXT NOT NULL,
        solution TEXT NOT NULL,
        tech_stack_json TEXT NOT NULL,
        specs_json TEXT,
        outcome TEXT,
        featured INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0, 1)),
        FOREIGN KEY (content_id) REFERENCES content_items(id) ON DELETE CASCADE,
        FOREIGN KEY (domain_id) REFERENCES domains(id) ON DELETE RESTRICT
      );
      CREATE INDEX IF NOT EXISTS idx_projects_domain_stage ON projects(domain_id, stage);
      CREATE INDEX IF NOT EXISTS idx_projects_featured ON projects(featured);

      CREATE TABLE IF NOT EXISTS products (
        content_id TEXT PRIMARY KEY,
        sku TEXT NOT NULL UNIQUE,
        availability TEXT NOT NULL,
        price_label TEXT,
        featured INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0, 1)),
        FOREIGN KEY (content_id) REFERENCES content_items(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS research_articles (
        content_id TEXT PRIMARY KEY,
        abstract TEXT NOT NULL,
        authors_json TEXT NOT NULL,
        tags_json TEXT NOT NULL,
        published_on TEXT,
        FOREIGN KEY (content_id) REFERENCES content_items(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_research_published_on ON research_articles(published_on);

      CREATE TABLE IF NOT EXISTS enquiries (
        id TEXT PRIMARY KEY,
        reference TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        email TEXT NOT NULL,
        organization TEXT,
        subject TEXT NOT NULL,
        message TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('new','reviewed','closed')),
        source_path TEXT,
        assigned_to TEXT,
        close_reason TEXT,
        metadata_json TEXT,
        created_at TEXT NOT NULL,
        reviewed_at TEXT,
        FOREIGN KEY (assigned_to) REFERENCES users(id) ON DELETE SET NULL
      );
      CREATE INDEX IF NOT EXISTS idx_enquiries_status_created ON enquiries(status, created_at);

      CREATE TABLE IF NOT EXISTS audit_events (
        id TEXT PRIMARY KEY,
        actor_id TEXT,
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        before_json TEXT,
        after_json TEXT,
        request_id TEXT NOT NULL,
        ip_hash TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_audit_entity_created ON audit_events(entity_type, entity_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_events(created_at);

      CREATE TABLE IF NOT EXISTS outbox_events (
        id TEXT PRIMARY KEY,
        event_type TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('pending','processing','sent','dead_letter')),
        attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
        max_attempts INTEGER NOT NULL DEFAULT 8 CHECK (max_attempts >= 1),
        next_attempt_at TEXT NOT NULL,
        idempotency_key TEXT NOT NULL UNIQUE,
        last_error TEXT,
        message_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_outbox_due ON outbox_events(status, next_attempt_at);

      CREATE TABLE IF NOT EXISTS config_options (
        id TEXT PRIMARY KEY,
        category TEXT NOT NULL CHECK (category IN ('platform','frame','propulsion','payload','electronics')),
        code TEXT NOT NULL,
        label TEXT NOT NULL,
        specs_json TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
        created_at TEXT NOT NULL,
        UNIQUE (category, code)
      );

      CREATE TABLE IF NOT EXISTS compatibility_rules (
        id TEXT PRIMARY KEY,
        source_option_id TEXT NOT NULL,
        target_option_id TEXT,
        rule_type TEXT NOT NULL CHECK (rule_type IN ('requires_platform_type','incompatible_pair','min_spec_threshold','max_spec_threshold','advisory_note')),
        expression_json TEXT NOT NULL,
        severity TEXT NOT NULL CHECK (severity IN ('PASS','WARN','BLOCK')),
        message TEXT NOT NULL,
        FOREIGN KEY (source_option_id) REFERENCES config_options(id) ON DELETE CASCADE,
        FOREIGN KEY (target_option_id) REFERENCES config_options(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS configurator_sessions (
        id TEXT PRIMARY KEY,
        session_key_hash TEXT NOT NULL,
        selections_json TEXT NOT NULL,
        result_json TEXT,
        enquiry_id TEXT,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        FOREIGN KEY (enquiry_id) REFERENCES enquiries(id) ON DELETE SET NULL
      );
      CREATE INDEX IF NOT EXISTS idx_config_sessions_expires ON configurator_sessions(expires_at);
      CREATE INDEX IF NOT EXISTS idx_config_sessions_key_hash ON configurator_sessions(session_key_hash);

      CREATE TABLE IF NOT EXISTS platform_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        site_title TEXT NOT NULL,
        tagline TEXT NOT NULL,
        contact_email TEXT NOT NULL,
        enquiry_notification_email TEXT NOT NULL,
        maintenance_mode INTEGER NOT NULL DEFAULT 0 CHECK (maintenance_mode IN (0, 1)),
        configurator_enabled INTEGER NOT NULL DEFAULT 1 CHECK (configurator_enabled IN (0, 1)),
        public_cache_ttl_seconds INTEGER NOT NULL DEFAULT 60,
        email_provider TEXT NOT NULL CHECK (email_provider IN ('mock', 'smtp')),
        updated_at TEXT NOT NULL,
        updated_by TEXT,
        FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS revoked_sessions (
        session_id TEXT PRIMARY KEY,
        revoked_at TEXT NOT NULL
      );
    `,
  },
];

export type { ContentType };
