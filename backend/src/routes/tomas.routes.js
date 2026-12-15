const { Router } = require('express');
const TomasController = require('../controllers/tomas.controller');
const { roleMiddleware } = require('../middlewares/roleMiddleware');
const { validarId } = require('../middlewares/validateMiddleware');

const router = Router();

router.get('/hoy', roleMiddleware('PACIENTE'), TomasController.obtenerDelDia);
router.get('/adherencia', roleMiddleware('PACIENTE'), TomasController.adherencia);
router.patch('/:id', validarId('id'), roleMiddleware('PACIENTE'), TomasController.cambiarEstado);

module.exports = router;
