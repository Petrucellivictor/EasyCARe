import type { NextFunction, Request, Response } from 'express';

type AsyncRequestHandler<Req extends Request, Res extends Response> = (
  req: Req,
  res: Res,
  next: NextFunction,
) => Promise<void>;

export function asyncHandler<Req extends Request = Request, Res extends Response = Response>(
  handler: AsyncRequestHandler<Req, Res>,
) {
  return (req: Req, res: Res, next: NextFunction): void => {
    handler(req, res, next).catch(next);
  };
}
