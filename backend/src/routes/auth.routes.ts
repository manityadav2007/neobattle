import { Router } from 'express';
import * as authController from '../controllers/auth.controller';
import { validate } from '../middleware/validate';
import { authenticate, optionalAuth } from '../middleware/authMiddleware';
import { authLimiter, loginLimiter, otpLimiter } from '../middleware/rateLimiter';
import {
  registerSchema,
  loginSchema,
  refreshTokenSchema,
  sendOtpSchema,
  resetPasswordSchema,
} from '../utils/validation.schemas';

const router = Router();

router.get('/check-username', authController.checkUsername);
router.post('/send-otp', optionalAuth, otpLimiter, validate(sendOtpSchema), authController.sendOtp);
router.post('/register', authLimiter, validate(registerSchema), authController.register);
router.post('/login', loginLimiter, validate(loginSchema), authController.login);
router.post('/reset-password', optionalAuth, otpLimiter, validate(resetPasswordSchema), authController.resetPassword);
router.post('/refresh', validate(refreshTokenSchema), authController.refresh);
router.post('/logout', authController.logout);
router.get('/me', authenticate, authController.me);
router.patch('/ign', authenticate, authController.updateIgn);

export default router;
