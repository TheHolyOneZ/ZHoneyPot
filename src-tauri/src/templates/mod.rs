use crate::domain::template::DeploymentTemplate;
use crate::domain::token::{Severity, TokenKind, TokenSpec};
use crate::tokens::{expand_path, first_free};
use serde_json::json;
use std::path::PathBuf;

pub struct TemplateItem {
    pub kind: TokenKind,
    pub candidates: Vec<&'static str>,
    pub display_name: &'static str,
    pub metadata: serde_json::Value,
    pub severity: Severity,
}

impl TemplateItem {
    pub fn candidate_paths(&self) -> Vec<PathBuf> {
        self.candidates.iter().map(|c| PathBuf::from(expand_path(c))).collect()
    }

    pub fn resolve(&self) -> Result<TokenSpec, String> {
        let candidates = self.candidate_paths();
        match first_free(&candidates) {
            Some(path) => Ok(TokenSpec {
                kind: self.kind.clone(),
                path: path.display().to_string(),
                display_name: Some(self.display_name.to_string()),
                metadata: self.metadata.clone(),
                severity: self.severity.clone(),
                callback_url: None,
            }),
            None => Err(format!(
                "Every candidate path is already taken ({})",
                self.candidates.join(", ")
            )),
        }
    }
}

struct Template {
    id: &'static str,
    name: &'static str,
    description: &'static str,
    items: fn() -> Vec<TemplateItem>,
}

const DB_DUMP: &str = "-- PostgreSQL database dump\n-- Dumped from database version 15.4\n\nSET statement_timeout = 0;\nSET client_encoding = 'UTF8';\n\nCREATE TABLE public.users (\n    id integer NOT NULL,\n    email character varying(255) NOT NULL,\n    password_hash character varying(255) NOT NULL\n);\n\nCOPY public.users (id, email, password_hash) FROM stdin;\n1\tadmin@internal.example\t$2b$12$Kq3pW9yXwz8b1M0aQe6P0uS1v2s3t4u5v6w7x8y9z0A1B2C3D4E5F\n2\tbilling@internal.example\t$2b$12$Zl0mN8bVcX7z6A5sD4fG3uH2jK1lQ0wE9rT8yU7iO6pA5sD4fG3hJ\n\\.\n";

const CRON_SCRIPT: &str = "#!/bin/sh\n# nightly database backup, runs from cron at 02:30\nexport PGPASSWORD='Pr0d-backup-2024!'\npg_dump -h db-prod.internal -U backup api | gzip > /var/backups/db/api-$(date +%F).sql.gz\naws s3 cp /var/backups/db/ s3://internal-db-backups/ --recursive\n";

fn developer_workstation() -> Vec<TemplateItem> {
    vec![
        TemplateItem {
            kind: TokenKind::AwsCredentials,
            candidates: vec!["~/.aws/credentials", "~/.aws/credentials.bak", "~/.aws/credentials.old"],
            display_name: "AWS credentials",
            metadata: json!({ "profile": "default", "region": "us-east-1" }),
            severity: Severity::Critical,
        },
        TemplateItem {
            kind: TokenKind::SshKeypair,
            candidates: vec!["~/.ssh/id_rsa_backup", "~/.ssh/id_ed25519.old"],
            display_name: "SSH backup key",
            metadata: json!({ "comment": "backup@workstation" }),
            severity: Severity::Critical,
        },
        TemplateItem {
            kind: TokenKind::Dotenv,
            candidates: vec!["~/projects/internal-api/.env", "~/projects/internal-api/.env.production"],
            display_name: ".env for internal-api",
            metadata: json!({ "app_name": "internal-api" }),
            severity: Severity::Warn,
        },
        TemplateItem {
            kind: TokenKind::GitRepo,
            candidates: vec!["~/projects/internal-tools", "~/projects/deploy-tools"],
            display_name: "internal-tools repository",
            metadata: json!({}),
            severity: Severity::Warn,
        },
        TemplateItem {
            kind: TokenKind::PasswordsTxt,
            candidates: vec!["~/Documents/passwords.txt", "~/Documents/passwords-old.txt"],
            display_name: "Password list",
            metadata: json!({}),
            severity: Severity::Critical,
        },
    ]
}

fn server_simulation() -> Vec<TemplateItem> {
    vec![
        TemplateItem {
            kind: TokenKind::AwsCredentials,
            candidates: vec!["/root/.aws/credentials", "~/srv/backup/aws-root-credentials"],
            display_name: "Root AWS credentials",
            metadata: json!({ "profile": "default", "region": "eu-central-1" }),
            severity: Severity::Critical,
        },
        TemplateItem {
            kind: TokenKind::GenericFile,
            candidates: vec!["/opt/scripts/db-backup.sh", "~/srv/scripts/db-backup.sh"],
            display_name: "Backup cron script",
            metadata: json!({ "content": CRON_SCRIPT }),
            severity: Severity::Critical,
        },
        TemplateItem {
            kind: TokenKind::GenericFile,
            candidates: vec!["/var/backups/db/prod-dump.sql", "~/srv/backups/prod-dump.sql"],
            display_name: "Production DB dump",
            metadata: json!({ "content": DB_DUMP }),
            severity: Severity::Critical,
        },
    ]
}

fn minimal() -> Vec<TemplateItem> {
    vec![
        TemplateItem {
            kind: TokenKind::AwsCredentials,
            candidates: vec!["~/.aws/credentials", "~/.aws/credentials.bak", "~/.aws/credentials.old"],
            display_name: "AWS credentials",
            metadata: json!({ "profile": "default", "region": "us-east-1" }),
            severity: Severity::Critical,
        },
        TemplateItem {
            kind: TokenKind::SshKeypair,
            candidates: vec!["~/.ssh/id_rsa_backup", "~/.ssh/id_ed25519.old"],
            display_name: "SSH backup key",
            metadata: json!({ "comment": "backup@workstation" }),
            severity: Severity::Critical,
        },
        TemplateItem {
            kind: TokenKind::PasswordsTxt,
            candidates: vec!["~/Documents/passwords.txt", "~/Documents/passwords-old.txt"],
            display_name: "Password list",
            metadata: json!({}),
            severity: Severity::Critical,
        },
    ]
}

const TEMPLATES: &[Template] = &[
    Template {
        id: "developer_workstation",
        name: "Developer workstation",
        description: "AWS keys, an SSH backup key, a project .env, a git repo with a leaked secret in its history, and a password list.",
        items: developer_workstation,
    },
    Template {
        id: "minimal",
        name: "Minimal",
        description: "The three files an intruder opens first: AWS keys, an SSH key, and a password list.",
        items: minimal,
    },
    Template {
        id: "server_simulation",
        name: "Server",
        description: "Root AWS keys, a backup script with a database password, and a production SQL dump. Uses system paths when writable, otherwise ~/srv.",
        items: server_simulation,
    },
];

pub fn list() -> Vec<DeploymentTemplate> {
    TEMPLATES
        .iter()
        .map(|t| DeploymentTemplate {
            id: t.id.into(),
            name: t.name.into(),
            description: t.description.into(),
            token_count: (t.items)().len(),
        })
        .collect()
}

pub fn items(id: &str) -> Option<Vec<TemplateItem>> {
    TEMPLATES.iter().find(|t| t.id == id).map(|t| (t.items)())
}
