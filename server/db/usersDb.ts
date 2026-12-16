import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { hashPasswordSync } from '../utils/passwordHash';

const __dirname =
  typeof import.meta?.url === 'string'
    ? path.dirname(fileURLToPath(import.meta.url))
    : path.resolve(process.cwd(), 'server/db');
const isServerlessRuntime = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);

export type Role =
  | 'Super Admin'
  | 'Admin'
  | 'Manager'
  | 'Sales'
  | 'Support Executive'
  | 'Marketing Executive'
  | 'Viewer';

export interface UserRecord {
  id: string;
  organizationId: string;
  name: string;
  email: string;
  role: Role;
  passwordHash: string;
  avatarUrl?: string;
  phone?: string;
  department?: string;
  status: 'Active' | 'Inactive';
  createdAt: string;
  updatedAt: string;
}

export type SafeUser = Omit<UserRecord, 'passwordHash'>;

const DATA_DIR =
  process.env.NODE_ENV === 'test' || isServerlessRuntime
    ? path.join(os.tmpdir(), 'inbox-crm-data')
    : path.resolve(__dirname, '../data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');

const INITIAL_ACCOUNTS: Array<{
  id: string;
  name: string;
  email: string;
  role: Role;
  rawPassword: string;
  department: string;
  phone: string;
  avatarUrl: string;
}> = [
    {
      id: 'usr_1',
      name: 'Tejas Chauhan',
      email: 'admin@inboxinfotech.com',
      role: 'Super Admin',
      rawPassword: 'admin@inbox2025',
      department: 'Executive Management',
      phone: '+91 98201 44521',
      avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
    },
    {
      id: 'usr_2',
      name: 'Ananya Sharma',
      email: 'ananya@inboxinfotech.com',
      role: 'Admin',
      rawPassword: 'admin@inbox2025',
      department: 'Sales Operations',
      phone: '+91 98450 11234',
      avatarUrl: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150&auto=format&fit=crop&q=80',
    },
    {
      id: 'usr_3',
      name: 'Vikramaditya Rao',
      email: 'manager@inboxinfotech.com',
      role: 'Manager',
      rawPassword: 'manager@inbox2025',
      department: 'Enterprise Sales',
      phone: '+91 98110 33490',
      avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80',
    },
    {
      id: 'usr_4',
      name: 'Rohan Mehta',
      email: 'sales@inboxinfotech.com',
      role: 'Sales',
      rawPassword: 'sales@inbox2025',
      department: 'Direct Sales',
      phone: '+91 98223 99812',
      avatarUrl: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150&auto=format&fit=crop&q=80',
    },
    {
      id: 'usr_5',
      name: 'Pooja Iyer',
      email: 'pooja@inboxinfotech.com',
      role: 'Sales',
      rawPassword: 'sales@inbox2025',
      department: 'Mid-Market Sales',
      phone: '+91 97401 55621',
      avatarUrl: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=150&auto=format&fit=crop&q=80',
    },
    {
      id: 'usr_11',
      name: 'Priya Menon',
      email: 'support@inboxinfotech.com',
      role: 'Support Executive',
      rawPassword: 'support@inbox2025',
      department: 'Customer Support',
      phone: '+91 98190 31122',
      avatarUrl: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=150&auto=format&fit=crop&q=80',
    },
    {
      id: 'usr_12',
      name: 'Kabir Malhotra',
      email: 'marketing@inboxinfotech.com',
      role: 'Marketing Executive',
      rawPassword: 'marketing@inbox2025',
      department: 'Growth Marketing',
      phone: '+91 98210 77890',
      avatarUrl: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=150&auto=format&fit=crop&q=80',
    },
  ];

class UsersDatabase {
  private users: UserRecord[] = [];

  constructor() {
    this.ensureInitialized();
  }

  private ensureInitialized() {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
    } catch {
      // Ignore directory creation failure on read-only serverless filesystems
    }

    if (fs.existsSync(USERS_FILE)) {
      try {
        const raw = fs.readFileSync(USERS_FILE, 'utf-8');
        this.users = JSON.parse(raw);
        return;
      } catch (err) {
        console.error('Failed reading users.json, re-seeding...', err);
      }
    }

    // Seed default test/demo accounts ONLY in test environment or when explicitly enabled
    const shouldSeedDemoUsers =
      process.env.NODE_ENV === 'test' || process.env.ENABLE_DEMO_SEED === 'true';

    if (!shouldSeedDemoUsers) {
      this.users = [];
      this.save();
      return;
    }

    const now = new Date().toISOString();
    this.users = INITIAL_ACCOUNTS.map((acc) => ({
      id: acc.id,
      organizationId: 'org_inbox_01',
      name: acc.name,
      email: acc.email.toLowerCase(),
      role: acc.role,
      passwordHash: hashPasswordSync(acc.rawPassword),
      department: acc.department,
      phone: acc.phone,
      avatarUrl: acc.avatarUrl,
      status: 'Active',
      createdAt: now,
      updatedAt: now,
    }));

    try {
      fs.writeFileSync(USERS_FILE, JSON.stringify(this.users, null, 2), 'utf-8');
    } catch {
      // Ignore write failure on read-only filesystems
    }
  }

  private save() {
    const payload = JSON.stringify(this.users, null, 2);
    void fs.promises.writeFile(USERS_FILE, payload, 'utf-8').catch((err) => {
      console.error('Failed saving usersDb:', err);
    });
  }

  public toSafeUser(user: UserRecord): SafeUser {
    const { passwordHash, ...safe } = user;
    return safe;
  }

  public findByEmail(email: string): UserRecord | undefined {
    const clean = email.trim().toLowerCase();
    return this.users.find((u) => u.email.toLowerCase() === clean);
  }

  public findById(id: string): UserRecord | undefined {
    return this.users.find((u) => u.id === id);
  }

  public create(
    data: Omit<UserRecord, 'createdAt' | 'updatedAt' | 'passwordHash' | 'status'> & {
      id?: string;
      password?: string;
      passwordHash?: string;
      status?: 'Active' | 'Inactive';
    }
  ): UserRecord {
    const now = new Date().toISOString();
    const computedHash = data.passwordHash || hashPasswordSync(data.password || '');
    const newUser: UserRecord = {
      id: data.id || `usr_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      organizationId: data.organizationId || 'org_inbox_01',
      name: data.name.trim(),
      email: data.email.trim().toLowerCase(),
      role: data.role || 'Sales',
      passwordHash: computedHash,
      department: data.department || 'Sales',
      phone: data.phone || '',
      avatarUrl:
        data.avatarUrl ||
        'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80',
      status: data.status || 'Active',
      createdAt: now,
      updatedAt: now,
    };

    this.users.push(newUser);
    this.save();
    return newUser;
  }

  public update(id: string, updates: Partial<UserRecord>): UserRecord | undefined {
    const index = this.users.findIndex((u) => u.id === id);
    if (index === -1) return undefined;

    this.users[index] = {
      ...this.users[index],
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    this.save();
    return this.users[index];
  }

  public remove(id: string): boolean {
    const index = this.users.findIndex((u) => u.id === id);
    if (index === -1) return false;
    this.users.splice(index, 1);
    this.save();
    return true;
  }

  public list(organizationId?: string): SafeUser[] {
    const filtered = organizationId
      ? this.users.filter((u) => u.organizationId === organizationId)
      : this.users;
    return filtered.map((u) => this.toSafeUser(u));
  }

  public count(): number {
    return this.users.length;
  }
}

export const usersDb = new UsersDatabase();
