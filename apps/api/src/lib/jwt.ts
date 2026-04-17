import jwt from 'jsonwebtoken';

export interface TokenPayload {
    userId: string;
    handle: string;
}

const JWT_EXPIRY = '6h';

function getSecret(): string {
    return process.env.JWT_SECRET ?? 'dev-secret';
}

export function signToken(
    payload: TokenPayload,
    options?: { expiresIn?: jwt.SignOptions['expiresIn'] },
): string {
    return jwt.sign(payload, getSecret(), { expiresIn: options?.expiresIn ?? JWT_EXPIRY });
}

export function decodeToken(token: string): TokenPayload {
    return jwt.verify(token, getSecret()) as TokenPayload;
}
