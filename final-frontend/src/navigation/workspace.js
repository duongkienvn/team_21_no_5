export const workspaceRoles = ['admin', 'hr', 'employee']

const features = {
  admin: [
    {
      id: 'accounts',
      label: 'Quản lý tài khoản công ty',
      title: 'Tài khoản công ty',
      icon: 'shield',
      description: 'Quản lý tài khoản HR và trạng thái truy cập của công ty.',
      routeName: 'admin-accounts',
    },
  ],
  hr: [
    {
      id: 'company',
      label: 'Công ty',
      title: 'Cấu hình công ty',
      icon: 'building',
      description: 'Thiết lập giờ làm, ngày làm việc và phép năm.',
      routeName: 'hr-company',
    },
    {
      id: 'departments',
      label: 'Phòng ban',
      title: 'Phòng ban',
      icon: 'org',
      description: 'Tổ chức các phòng ban và trưởng phòng.',
      routeName: 'hr-departments',
      relatedRoutes: ['hr-departments-create', 'hr-departments-edit'],
    },
    {
      id: 'employees',
      label: 'Nhân viên',
      title: 'Nhân viên',
      icon: 'users',
      description: 'Xem danh sách và thông tin công việc của nhân viên.',
      routeName: 'hr-employees',
      relatedRoutes: ['hr-employee-registration', 'hr-employee-edit'],
    },
    {
      id: 'attendance',
      label: 'Bảng công tháng',
      title: 'Bảng công tháng',
      icon: 'clock',
      description: 'Xem và điều chỉnh dữ liệu chấm công.',
      routeName: 'hr-attendance',
      relatedRoutes: ['hr-attendance-edit'],
    },
    {
      id: 'leave',
      label: 'Duyệt nghỉ phép',
      title: 'Duyệt nghỉ phép',
      icon: 'calendar',
      description: 'Xử lý các đơn nghỉ của nhân viên.',
      routeName: 'hr-leave',
    },
    {
      id: 'profile',
      label: 'Hồ sơ',
      title: 'Hồ sơ HR',
      icon: 'user',
      description: 'Cập nhật tên hiển thị và ảnh đại diện tài khoản.',
      routeName: 'hr-profile',
    },
  ],
  employee: [
    {
      id: 'attendance',
      label: 'Chấm công / Lịch sử',
      title: 'Chấm công và lịch sử',
      icon: 'clock',
      description: 'Theo dõi thời gian làm việc và lịch sử chấm công cá nhân.',
      routeName: 'employee-attendance',
    },
    {
      id: 'leave',
      label: 'Đơn của tôi',
      title: 'Đơn nghỉ của tôi',
      icon: 'calendar',
      description: 'Theo dõi trạng thái các đơn nghỉ phép của bạn.',
      routeName: 'employee-leave',
    },
    {
      id: 'leave-create',
      label: 'Tạo đơn nghỉ',
      title: 'Tạo đơn nghỉ phép',
      icon: 'plus',
      description: 'Gửi yêu cầu nghỉ và theo dõi kết quả duyệt.',
      routeName: 'employee-leave-create',
    },
    {
      id: 'profile',
      label: 'Hồ sơ của tôi',
      title: 'Hồ sơ của tôi',
      icon: 'user',
      description: 'Xem và cập nhật thông tin cá nhân của bạn.',
      routeName: 'employee-profile',
    },
  ],
}

export function homeForRole(role) {
  return workspaceRoles.includes(role) ? { name: `${role}-home` } : null
}
export function homePathForRole(role) {
  return workspaceRoles.includes(role) ? `/${role}/home` : '/login'
}
export function workspaceFeatures(role) {
  return features[role] || []
}

export function workspaceNavigation(role, router) {
  if (!homeForRole(role)) return []
  return [
    { id: 'home', label: 'Trang chủ', icon: 'home', to: homeForRole(role) },
    ...workspaceFeatures(role).map((feature) => ({
      ...feature,
      to: router.hasRoute(feature.routeName) ? { name: feature.routeName } : undefined,
      unavailable: !router.hasRoute(feature.routeName),
    })),
  ]
}

export function workspaceAvatar(role, filename, apiBase) {
  const safeAvatar =
    typeof filename === 'string' &&
    filename.trim() &&
    !['.', '..'].includes(filename) &&
    !filename.includes('/') &&
    !filename.includes('\\') &&
    [...filename].every((char) => char.charCodeAt(0) > 31)
  const avatarBase = `${apiBase.replace(/\/+$/, '')}/avatar/`
  const avatarName = safeAvatar ? encodeURIComponent(filename) : ''
  const employeeUpload = role === 'employee' && /^[a-f0-9]{32}\.(?:jpg|png)$/.test(filename)
  return {
    avatar:
      role !== 'admin' && avatarName
        ? `${avatarBase}${employeeUpload ? 'employee/' : ''}${avatarName}`
        : '',
    avatarFallback: employeeUpload ? avatarBase + avatarName : '',
  }
}

export function workspaceSession(auth, apiBase) {
  const identity = auth.identity
  if (!identity || !workspaceRoles.includes(identity.role)) return null
  return {
    role: identity.role,
    name: identity.role === 'admin' ? identity.login_id : identity.name,
    companyName: auth.company?.name || '',
    employeeCode: identity.role === 'employee' ? identity.code : '',
    ...workspaceAvatar(identity.role, auth.avatar, apiBase),
    lastLogin: /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(identity.logged_in_at || '')
      ? identity.logged_in_at.slice(0, 16)
      : '—',
  }
}
