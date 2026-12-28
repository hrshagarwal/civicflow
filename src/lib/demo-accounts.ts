// Public credentials for the explicitly labelled local demo database only.
// Real accounts created by setup-accounts.ts receive random passwords.
export const DEMO_PASSWORD = "hackup@2026";
export const DEMO_ACCOUNTS = [
  { email: "resident@civicflow.local", label: "Resident · Kanpur", group: "Resident", description: "Report garbage heaps and follow clearance progress." },
  { email: "crew.kanpur@civicflow.local", label: "Crew · Kanpur", group: "Sanitation crew", description: "Follow Kanpur's shift route and mark heaps cleared." },
  { email: "crew.saharanpur@civicflow.local", label: "Crew · Saharanpur", group: "Sanitation crew", description: "Follow Saharanpur's shift route and mark heaps cleared." },
  { email: "supervisor.kanpur@civicflow.local", label: "Supervisor · Kanpur", group: "Ward supervisor", description: "Review Kanpur reports, adjust priorities and publish shift settings." },
  { email: "supervisor.saharanpur@civicflow.local", label: "Supervisor · Saharanpur", group: "Ward supervisor", description: "Review Saharanpur reports, adjust priorities and publish shift settings." },
  { email: "admin@civicflow.local", label: "Admin · Both cities", group: "Administrator", description: "Manage city operations, user accounts and access across both cities." },
] as const;
