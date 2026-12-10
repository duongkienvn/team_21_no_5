// UX validation mirrors No1; the PHP endpoint remains authoritative.
export function validateLogin({ company_code = '', username = '', password = '' }) {
  const errors = {}
  if ([...company_code.trim()].length > 20)
    errors.company_code = 'Mã công ty, email hoặc mật khẩu không đúng.'
  if (!username.trim()) errors.username = 'Hãy nhập login id'
  else if ([...username.trim()].length < 4) errors.username = 'Hãy nhập login id tối thiểu 4 ký tự'
  if (!password) errors.password = 'Hãy nhập password'
  else if ([...password].length < 6) errors.password = 'Hãy nhập mật khẩu tối thiểu 6 ký tự'
  return errors
}
