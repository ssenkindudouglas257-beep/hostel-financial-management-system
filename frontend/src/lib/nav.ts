export type Role = 'owner' | 'accountant';
// Set ready: true only when the screen works, so no link ever leads nowhere.
const items = [
  { label: 'Dashboard', to: '/', ready: false }, { label: 'Students', to: '/students', ready: false },
  { label: 'Academic periods', to: '/periods', ready: false }, { label: 'Fee management', to: '/fees', ready: false },
  { label: 'Payments', to: '/payments/new', ready: false }, { label: 'Expenses', to: '/expenses', ready: false },
  { label: 'Reports', to: '/reports', ready: false }, { label: 'Users', to: '/users', ready: false, owner: true },
  { label: 'Settings', to: '/settings', ready: false, owner: true },
];
export const visibleNav = (role: Role, list = items) => list.filter(i => i.ready && (!i.owner || role === 'owner'));
