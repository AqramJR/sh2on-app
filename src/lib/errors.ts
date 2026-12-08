export function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    if (error.message.includes('auth/invalid-credential')) {
      return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.'
    }
    if (error.message.includes('auth/email-already-in-use')) {
      return 'هذا البريد الإلكتروني مسجل بالفعل.'
    }
    if (error.message.includes('auth/weak-password')) {
      return 'كلمة المرور ضعيفة — استخدم 6 أحرف على الأقل.'
    }
    if (error.message.includes('auth/invalid-email')) {
      return 'صيغة البريد الإلكتروني غير صحيحة.'
    }
    if (error.message.includes('auth/network-request-failed')) {
      return 'تعذر الاتصال بالشبكة. تحقق من الإنترنت وحاول مرة أخرى.'
    }
    if (
      error.message.includes('permission-denied') ||
      error.message.includes('Missing or insufficient permissions')
    ) {
      return 'لا يملك هذا الحساب صلاحية الوصول. أضف UID الخاص به إلى مجموعة admins في Firestore ثم أعد المحاولة.'
    }
    if (error.message.includes('auth/unauthorized-domain')) {
      return 'هذا النطاق غير مصرح به في Firebase Authentication. أضفه من Authorized domains.'
    }
    if (error.message.includes('auth/operation-not-allowed')) {
      return 'تسجيل الدخول بالبريد الإلكتروني غير مفعّل في Firebase Authentication.'
    }
    return error.message
  }
  return 'حدث خطأ غير متوقع.'
}
