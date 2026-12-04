// An error with an HTTP status and a short code. The error handler in create-app turns it into JSON.
export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    public detail?: string,
  ) {
    super(code);
  }
}
