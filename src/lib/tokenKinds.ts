import type { ComponentType } from "react";
import {
  Cloud,
  Container,
  File,
  FileCode2,
  GitBranch,
  KeyRound,
  LockKeyhole,
  Package,
  PackageOpen,
  ShipWheel,
} from "lucide-react";
import type { Token, TokenKind } from "./types";

export interface TokenKindDef {
  kind: TokenKind;
  label: string;
  short: string;
  icon: ComponentType<{ className?: string; strokeWidth?: number }>;
  realism: 1 | 2 | 3 | 4 | 5;
  description: string;
  signal: string;
  paths: string[];
  isDirectory?: boolean;
  acceptsContent?: boolean;
}

export const TOKEN_KINDS: TokenKindDef[] = [
  {
    kind: "aws_credentials",
    label: "AWS credentials",
    short: "AWS",
    icon: Cloud,
    realism: 5,
    description: "An access key and secret in the exact AKIA format the AWS CLI writes.",
    signal: "Cloud-key stealers and infostealer malware look here first.",
    paths: ["~/.aws/credentials", "~/.aws/credentials.bak", "~/backup/aws-credentials"],
  },
  {
    kind: "dotenv",
    label: ".env file",
    short: ".env",
    icon: FileCode2,
    realism: 5,
    description: "DATABASE_URL, JWT_SECRET and a Stripe key, laid out like a real project config.",
    signal: "Secret scrapers sweep every project folder for one.",
    paths: ["~/projects/app/.env", "~/projects/api/.env", "~/code/backend/.env.production"],
  },
  {
    kind: "ssh_keypair",
    label: "SSH key",
    short: "SSH",
    icon: KeyRound,
    realism: 5,
    description: "A freshly generated ed25519 private key in OpenSSH format.",
    signal: "Anything enumerating ~/.ssh will open it.",
    paths: ["~/.ssh/id_rsa_backup", "~/.ssh/id_ed25519.old", "~/.ssh/deploy_key"],
  },
  {
    kind: "git_repo",
    label: "Git repository",
    short: "git",
    icon: GitBranch,
    realism: 4,
    description: "A real repo with five commits. An AWS key was committed in the third and removed in the fourth.",
    signal: "Someone running git log or a history scanner on your projects.",
    paths: ["~/projects/internal-tools", "~/projects/deploy-scripts", "~/dev/infra-tools"],
    isDirectory: true,
  },
  {
    kind: "passwords_txt",
    label: "Password list",
    short: "passwords",
    icon: LockKeyhole,
    realism: 4,
    description: "A plain text list of sites and passwords, the way people actually keep them.",
    signal: "No legitimate program reads this. Any access is worth a look.",
    paths: ["~/Documents/passwords.txt", "~/Desktop/passwords.txt", "~/Documents/accounts-old.txt"],
  },
  {
    kind: "kube_config",
    label: "Kubeconfig",
    short: "kube",
    icon: ShipWheel,
    realism: 4,
    description: "Cluster, user and token entries for a production Kubernetes context.",
    signal: "Attackers pivoting from a laptop into container infrastructure.",
    paths: ["~/.kube/config", "~/.kube/config.bak", "~/backup/kubeconfig"],
  },
  {
    kind: "docker_config",
    label: "Docker config",
    short: "docker",
    icon: Container,
    realism: 4,
    description: "A registry auth entry for Docker Hub in config.json.",
    signal: "Supply-chain attackers who want to push images under your name.",
    paths: ["~/.docker/config.json", "~/.docker/config.json.bak"],
  },
  {
    kind: "npmrc",
    label: ".npmrc",
    short: "npm",
    icon: Package,
    realism: 3,
    description: "An npm registry auth token with publish rights.",
    signal: "Package-publishing access is a prize for supply-chain attacks.",
    paths: ["~/.npmrc", "~/projects/app/.npmrc"],
  },
  {
    kind: "pypirc",
    label: ".pypirc",
    short: "PyPI",
    icon: PackageOpen,
    realism: 3,
    description: "PyPI upload credentials for twine.",
    signal: "Same as npm, for the Python ecosystem.",
    paths: ["~/.pypirc", "~/projects/.pypirc"],
  },
  {
    kind: "generic_file",
    label: "Custom file",
    short: "file",
    icon: File,
    realism: 2,
    description: "Any file with content you write yourself.",
    signal: "Whatever you had in mind when you placed it.",
    paths: ["~/Documents/notes.txt", "~/Documents/vpn-config.ovpn", "~/backup/config.json"],
    acceptsContent: true,
  },
];

const BY_KIND = new Map(TOKEN_KINDS.map((k) => [k.kind, k]));

export function kindDef(kind: TokenKind): TokenKindDef {
  return BY_KIND.get(kind) ?? TOKEN_KINDS[TOKEN_KINDS.length - 1];
}

export function tokenName(token: Pick<Token, "display_name" | "kind">): string {
  const name = token.display_name?.trim();
  return name ? name : kindDef(token.kind).label;
}
