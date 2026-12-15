const { Router } = require('express');
const AuthController = require('../controllers/auth.controller');
const { authMiddleware } = require('../middlewares/authMiddleware');
const { validarCamposRequeridos } = require('../middlewares/validateMiddleware');

const router = Router();

router.post('/login', validarCamposRequeridos(['email', 'password']), AuthController.login);
router.post('/registro', validarCamposRequeridos(['nombre', 'email', 'password']), AuthController.registro);
router.post('/seed', AuthController.seedDemo);
router.get('/perfil', authMiddleware, AuthController.perfil);
router.patch('/perfil', authMiddleware, AuthController.actualizarPerfil);

module.exports = router;
