const { Router } = require('express');
const CatalogoController = require('../controllers/catalogo.controller');

const router = Router();

router.get('/', CatalogoController.listarMedicamentos);
router.get('/interacciones', CatalogoController.listarInteracciones);

module.exports = router;
