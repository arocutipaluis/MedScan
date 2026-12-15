const { Router } = require('express');
const multer = require('multer');
const RecetasController = require('../controllers/recetas.controller');
const { roleMiddleware } = require('../middlewares/roleMiddleware');
const { validarId } = require('../middlewares/validateMiddleware');

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

// Rutas específicas antes de /:id
router.get('/revision/bandeja', roleMiddleware('CUIDADOR'), RecetasController.bandejaRevision);
router.post('/escanear', roleMiddleware('PACIENTE'), upload.single('imagen'), RecetasController.escanear);

// Rutas del paciente y compartidas
router.get('/', roleMiddleware('PACIENTE'), RecetasController.listarMias);
router.get('/:id', validarId('id'), RecetasController.obtenerPorId);
router.patch(
  '/:id/medicamentos/:medId',
  validarId('id'),
  validarId('medId'),
  RecetasController.actualizarMedicamento
);
router.post('/:id/solicitar-revision', validarId('id'), roleMiddleware('PACIENTE'), RecetasController.solicitarRevision);
router.patch('/:id/estado-activo', validarId('id'), roleMiddleware('PACIENTE'), RecetasController.cambiarActiva);
router.post('/:id/validar', validarId('id'), roleMiddleware('CUIDADOR'), RecetasController.validarReceta);

module.exports = router;
