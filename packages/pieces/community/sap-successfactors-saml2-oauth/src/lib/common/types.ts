export type SuccessFactorsAuthProps = {
  api_server_url: string;
  company_id: string;
  client_id: string;
  user_id: string;
  private_key: string;
  certificate: string | undefined;
};

export type SuccessFactorsODataSingleResponse<T> = {
  d: T;
};

export type SuccessFactorsUser = {
  userId?: string | null;
  username?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  defaultFullName?: string | null;
  email?: string | null;
  status?: string | null;
  empId?: string | null;
  department?: string | null;
  division?: string | null;
  title?: string | null;
};
