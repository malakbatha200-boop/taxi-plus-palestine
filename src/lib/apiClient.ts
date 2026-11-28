import { auth } from './firebase';

export class ApiClientError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { requireAuth?: boolean } = {}
): Promise<T> {
  const { requireAuth = true, headers = {}, ...rest } = options;
  const reqHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(headers as Record<string, string>),
  };

  if (requireAuth) {
    const user = auth.currentUser;
    if (!user) {
      throw new ApiClientError('يرجى تسجيل الدخول أولاً.', 401);
    }
    const token = await user.getIdToken();
    reqHeaders.Authorization = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(path, {
      ...rest,
      headers: reqHeaders,
    });
  } catch {
    throw new ApiClientError(
      'تعذر الاتصال بالخادم. يرجى التحقق من اتصال الإنترنت والمحاولة مجددًا.',
      0,
      'NETWORK_OFFLINE'
    );
  }

  let payload: any = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    throw new ApiClientError(
      payload?.error || `فشل الطلب (${response.status})`,
      response.status,
      payload?.code
    );
  }

  return payload as T;
}
