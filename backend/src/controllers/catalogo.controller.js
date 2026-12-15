const CatalogoRepository = require('../repositories/catalogo.repository');
const InteraccionRepository = require('../repositories/interaccion.repository');

const CatalogoController = {
  // GET /api/catalogo?q=amoxi
  async listarMedicamentos(req, res) {
    const q = String(req.query.q || '').trim();
    const medicamentos = await CatalogoRepository.listarTodos(q);
    return res.json(medicamentos);
  },

  // GET /api/catalogo/interacciones
  async listarInteracciones(req, res) {
    const interacciones = await InteraccionRepository.listarTodas();
    return res.json(interacciones);
  },
};

module.exports = CatalogoController;
