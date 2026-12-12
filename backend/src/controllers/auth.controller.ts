import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { AuthenticatedRequest } from '../middleware/auth.middleware.js';
import { User } from '../models/User.js';

function createAuthToken(userId: string): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET is not configured in environment variables');
  }

  return jwt.sign({ userId }, secret, { expiresIn: '7d' });
}

export async function signup(req: Request, res: Response) {
  try {
    const rawUsername = req.body?.username;
    const rawEmail = req.body?.email;
    const rawPassword = req.body?.password;

    if (
      typeof rawUsername !== 'string' ||
      typeof rawEmail !== 'string' ||
      typeof rawPassword !== 'string'
    ) {
      return res.status(400).json({
        error: 'Username, email and password are required',
      });
    }

    const username = rawUsername.trim();
    const email = rawEmail.trim().toLowerCase();

    if (!username || !email || rawPassword.length < 6) {
      return res.status(400).json({
        error: 'Provide valid credentials with a password of at least 6 characters.',
      });
    }

    const existingUser = await User.findOne({
      $or: [{ email }, { username }],
    });

    if (existingUser) {
      return res.status(409).json({
        error: 'An account with that email or username already exists.',
      });
    }

    const newUser = await User.create({
      username,
      email,
      password: rawPassword,
    });

    const token = createAuthToken(newUser._id.toString());

    return res.status(201).json({
      message: 'User created successfully',
      token,
      user: {
        id: newUser._id,
        username: newUser.username,
        email: newUser.email,
      },
    });
  } catch (error) {
    console.error('Signup error:', error);
    return res.status(500).json({
      error: 'Internal server error',
    });
  }
}

export async function login(req: Request, res: Response) {
  try {
    const rawEmail = req.body?.email;
    const password = req.body?.password;

    if (typeof rawEmail !== 'string' || typeof password !== 'string') {
      return res.status(400).json({
        error: 'Email and password are required',
      });
    }

    const email = rawEmail.trim().toLowerCase();
    if (!email || !password) {
      return res.status(400).json({
        error: 'Valid email and password are required',
      });
    }

    const user = await User.findOne({ email }).select('+password');
    if (!user) {
      return res.status(401).json({
        error: 'Invalid email or password',
      });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({
        error: 'Invalid email or password',
      });
    }

    const token = createAuthToken(user._id.toString());

    return res.status(200).json({
      message: 'Logged in successfully',
      token,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({
      error: 'Internal server error',
    });
  }
}

export async function getMe(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.userId) {
      return res.status(401).json({
        error: 'Authentication token is missing or invalid',
      });
    }

    const user = await User.findById(req.userId).select('_id username email').lean();
    if (!user) {
      return res.status(401).json({
        error: 'User not found',
      });
    }

    const id = user._id.toString();
    return res.status(200).json({
      user: {
        id,
        _id: id,
        username: user.username,
        email: user.email,
      },
    });
  } catch (error) {
    console.error('Get me error:', error);
    return res.status(500).json({
      error: 'Internal server error',
    });
  }
}