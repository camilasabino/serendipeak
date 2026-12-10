import { LEGEND_LOCALES, type LegendLocale } from '@maptoolkit/maplibre-legend-control';
import type { Catalog } from '../../i18n/catalog';
import type { Locale } from '../../i18n/locales';

// The legend names its rows from the style's `maptoolkit:legend` manifest, which is published in
// German and English only. Other languages are written over the rows the control has drawn, found by
// the manifest's own keys, so the style is never rewritten. A key without a translation keeps the
// provider's English.

interface LegendTranslation {
	groups: Readonly<Record<string, string>>;
	/** By `group:key`. */
	entries: Readonly<Record<string, string>>;
}

interface LegendWording {
	/** The control's own strings, under the provider's keys. */
	chrome: LegendLocale;
	/** Undefined where the manifest already speaks the language. */
	rows: LegendTranslation | undefined;
}

const SPANISH_ROWS: LegendTranslation = {
	groups: {
		road: 'Caminos y transporte',
		water: 'Hidrografía',
		border: 'Límites',
		poi: 'Puntos de interés',
		building: 'Edificios',
		relief: 'Relieve',
		place: 'Lugares',
		nature: 'Paisaje'
	},
	entries: {
		'water:area_ocean': 'Océano',
		'water:area_lagoon': 'Laguna, puerto',
		'water:area_inland': 'Superficie de agua',
		'water:intermittent': 'Agua intermitente',
		'water:waterway': 'Río, arroyo',
		'water:waterway_intermittent': 'Curso de agua intermitente',
		'water:bathymetry_vector': 'Batimetría',
		'water:river': 'Nombre de río',
		'water:stream': 'Nombre de arroyo',
		'water:canal': 'Nombre de canal',
		'water:water': 'Nombre del cuerpo de agua',
		'water:bay': 'Bahía',
		'water:sea': 'Mar',
		'water:ocean': 'Océano',
		'water:strait': 'Estrecho',
		'water:reef': 'Arrecife',
		'relief:contour_multicolored': 'Curva de nivel',
		'border:protected_area': 'Límite de área protegida',
		'border:admin_province': 'Límite provincial',
		'border:admin_country': 'Límite internacional',
		'border:admin_disputed': 'Límite en disputa',
		'building:footprint_multicolored': 'Edificio',
		'road:hiking': 'Ruta de senderismo',
		'road:path_urban': 'Camino peatonal',
		'road:rail': 'Ferrocarril',
		'road:ferry': 'Ferri',
		'road:path_steps': 'Escaleras',
		'road:path_mountain': 'Sendero de montaña',
		'road:path_alpine': 'Sendero alpino',
		'road:path': 'Sendero',
		'road:minor': 'Camino secundario',
		'road:minor_pedestrian': 'Zona peatonal, calle residencial',
		'road:minor_track': 'Camino rural',
		'road:major_medium': 'Carretera secundaria',
		'road:major_dark': 'Carretera principal',
		'road:aerialway': 'Transporte por cable',
		'road:aerialway_goods_lift': 'Teleférico de carga',
		'road:aerialway_chair_lift': 'Telesilla',
		'road:aerialway_gondola': 'Telecabina',
		'road:aerialway_drag_lift': 'Telesquí',
		'road:restriction_public': 'Acceso prohibido',
		'road:restriction_bicycle': 'Bicicletas prohibidas',
		'road:oneway_bicycle_symbol': 'Sentido único, abierto a bicicletas',
		'road:minor_oneway_symbol': 'Calle de sentido único',
		'road:hiking_label': 'Nombre de la ruta de senderismo',
		'road:hiking_shield': 'Número de la ruta de senderismo',
		'road:hiking_node_shield': 'Nodo de la red de senderos',
		'road:path_alpine_via_ferrata_symbol': 'Vía ferrata',
		'road:path_scale_label': 'Dificultad (SAC, vía ferrata)',
		'road:path_via_ferrata_scale_label': 'Grado de vía ferrata',
		'road:path_sac_scale_label': 'Escala de senderismo SAC',
		'road:piste_nordic': 'Pista de esquí de fondo',
		'road:piste_nordic_label': 'Símbolo de esquí de fondo',
		'road:piste_alpine': 'Pista de esquí',
		'road:piste_alpine_label': 'Nombre de pista',
		'road:piste_alpine_shield': 'Número de pista',
		'road:downhill-easy': 'Pista de esquí, fácil',
		'road:downhill-intermediate': 'Pista de esquí, intermedia',
		'road:downhill-advanced': 'Pista de esquí, difícil',
		'road:downhill-freeride': 'Ruta de freeride',
		'road:cycling_route': 'Ruta ciclista',
		'road:cycling_route_mtb': 'Ruta de bicicleta de montaña',
		'road:cycling_route_label': 'Nombre de la ruta ciclista',
		'road:cycling_route_shield': 'Número de la ruta ciclista',
		'road:cycling_route_node_shield': 'Nodo de la red ciclista',
		'road:cycling_infra_lane': 'Carril bici',
		'road:cycling_infra_sidepath': 'Ciclovía lateral',
		'road:cycling_infra_designated': 'Ciclovía',
		'road:cycling_infra_mtb': 'Sendero de bicicleta de montaña',
		'road:walls': 'Muralla, muelle',
		'road:bridge_area': 'Puente',
		'road:major_shield': 'Número de carretera',
		'road:major_junction_label': 'Enlace o salida de autopista',
		'nature:pedestrian': 'Zona peatonal',
		'nature:wood': 'Bosque',
		'nature:grass': 'Pradera',
		'nature:scrub': 'Matorral',
		'nature:fell': 'Pradera de altura',
		'nature:rock': 'Roca',
		'nature:farmland': 'Tierra de cultivo',
		'nature:sand': 'Arena',
		'nature:wetland': 'Humedal',
		'nature:ice': 'Hielo',
		'nature:glacier': 'Glaciar',
		'nature:tidalflat': 'Llanura de marea',
		'nature:salt_desert': 'Salar',
		'nature:residential': 'Zona residencial',
		'nature:park': 'Parque',
		'nature:cemetery': 'Cementerio',
		'nature:parking': 'Estacionamiento',
		'nature:school': 'Escuela',
		'nature:hospital': 'Hospital',
		'nature:pitch': 'Campo deportivo',
		'nature:quarry': 'Cantera',
		'nature:aeroway': 'Aeródromo',
		'nature:flowerbed': 'Cantero de flores',
		'nature:military': 'Zona militar',
		'nature:national_park': 'Parque nacional',
		'nature:protected_area': 'Área protegida',
		'nature:aboriginal_lands': 'Territorio indígena',
		'place:continent': 'Continente',
		'place:country': 'País',
		'place:state': 'Estado',
		'place:province': 'Provincia',
		'place:region': 'Región',
		'place:city': 'Ciudad',
		'place:town': 'Localidad',
		'place:village': 'Pueblo',
		'place:hamlet': 'Caserío',
		'place:borough': 'Distrito',
		'place:suburb': 'Suburbio',
		'place:quarter': 'Sector',
		'place:neighbourhood': 'Barrio',
		'place:isolated_dwelling': 'Vivienda aislada',
		'place:locality': 'Paraje',
		'place:island': 'Isla',
		'place:islet': 'Islote',
		'place:landform': 'Accidente geográfico',
		'place:natural_area': 'Área natural',
		'place:peak': 'Cumbre',
		'place:mountain_pass': 'Paso de montaña, collado',
		'place:farmland': 'Tierra de cultivo',
		'place:developed_area': 'Área urbanizada',
		'place:bridge': 'Puente',
		'place:cemetery': 'Cementerio',
		'place:building': 'Edificio',
		'place:national_park': 'Parque nacional',
		'place:protected_area': 'Área protegida',
		'place:aboriginal_lands': 'Territorio indígena',
		'place:military': 'Zona militar',
		'place:park': 'Parque',
		'place:winter_sports': 'Centro de esquí',
		'place:glacier': 'Glaciar',
		'place:mountain_range': 'Cordillera',
		'place:valley': 'Valle',
		'place:dam': 'Represa',
		'poi:peak': 'Cumbre',
		'poi:mountain_pass': 'Paso de montaña, collado',
		'poi:alpine_hut': 'Refugio de montaña',
		'poi:lodging': 'Alojamiento',
		'poi:campsite': 'Camping',
		'poi:restaurant': 'Restaurante',
		'poi:fast_food': 'Comida rápida',
		'poi:cafe': 'Cafetería',
		'poi:bar': 'Bar, discoteca',
		'poi:beer': 'Cervecería',
		'poi:ice_cream': 'Heladería',
		'poi:bakery': 'Panadería',
		'poi:alcohol_shop': 'Tienda de bebidas y vinos',
		'poi:shop': 'Tienda',
		'poi:grocery': 'Supermercado',
		'poi:market': 'Mercado',
		'poi:bicycle': 'Bicicletería',
		'poi:car': 'Concesionario',
		'poi:clothing_store': 'Tienda de ropa',
		'poi:shoes': 'Zapatería',
		'poi:computer': 'Tienda de electrónica',
		'poi:furniture': 'Mueblería',
		'poi:doityourself': 'Ferretería',
		'poi:florist': 'Florería, vivero',
		'poi:music': 'Tienda de música, centro cultural',
		'poi:laundry': 'Lavandería',
		'poi:bank': 'Banco',
		'poi:atm': 'Cajero automático',
		'poi:hospital': 'Hospital',
		'poi:pharmacy': 'Farmacia',
		'poi:college': 'Universidad, instituto superior',
		'poi:school': 'Escuela, jardín de infantes',
		'poi:library': 'Biblioteca, librería',
		'poi:town_hall': 'Organismo público, municipalidad',
		'poi:police': 'Comisaría',
		'poi:fire_station': 'Cuartel de bomberos',
		'poi:border_control': 'Control fronterizo',
		'poi:post': 'Oficina de correos',
		'poi:toilets': 'Baños',
		'poi:rail': 'Estación de tren',
		'poi:rail_metro': 'Estación de metro',
		'poi:rail_monorail': 'Estación de monorriel',
		'poi:rail_funicular': 'Estación de funicular',
		'poi:rail_miniature': 'Estación de tren en miniatura',
		'poi:tram': 'Parada de tranvía',
		'poi:bus_stop': 'Parada o terminal de autobús',
		'poi:entrance': 'Entrada de estación',
		'poi:aerodrome': 'Aeropuerto, aeródromo',
		'poi:ferry_terminal': 'Terminal de ferri',
		'poi:harbor': 'Puerto, marina',
		'poi:gondola': 'Estación de telecabina',
		'poi:chair_lift': 'Estación de telesilla',
		'poi:drag_lift': 'Estación de telesquí',
		'poi:goods': 'Estación de teleférico de carga',
		'poi:parking': 'Estacionamiento',
		'poi:bicycle_parking': 'Estacionamiento de bicicletas',
		'poi:bicycle_rental': 'Alquiler de bicicletas',
		'poi:bicycle_repair_station': 'Estación de reparación de bicicletas',
		'poi:car_rental': 'Alquiler de autos',
		'poi:car_repair': 'Taller mecánico',
		'poi:fuel': 'Estación de servicio',
		'poi:charging_station': 'Estación de carga',
		'poi:toll_booth': 'Peaje',
		'poi:attraction': 'Atracción',
		'poi:viewpoint': 'Mirador',
		'poi:observation_tower': 'Torre de observación',
		'poi:museum': 'Museo',
		'poi:art_gallery': 'Galería, tienda de arte',
		'poi:theatre': 'Teatro',
		'poi:cinema': 'Cine',
		'poi:zoo': 'Zoológico',
		'poi:aquarium': 'Acuario',
		'poi:theme_park': 'Parque temático',
		'poi:pyramid': 'Pirámide',
		'poi:castle': 'Castillo',
		'poi:fort': 'Fuerte',
		'poi:city_gate': 'Puerta de la ciudad',
		'poi:ruins': 'Ruinas, sitio arqueológico',
		'poi:monument': 'Monumento, obra de arte',
		'poi:tomb': 'Tumba',
		'poi:lighthouse': 'Faro',
		'poi:windmill': 'Molino de viento',
		'poi:water_tower': 'Torre de agua',
		'poi:communications_tower': 'Torre de transmisión',
		'poi:defensive_tower': 'Torre defensiva',
		'poi:flagpole': 'Mástil',
		'poi:solar': 'Planta solar',
		'poi:wind': 'Aerogenerador',
		'poi:religious_christian': 'Iglesia, capilla',
		'poi:religious_muslim': 'Mezquita',
		'poi:religious_jewish': 'Sinagoga',
		'poi:religious_buddhist': 'Templo budista',
		'poi:religious_hindu': 'Templo hinduista',
		'poi:religious_shinto': 'Santuario sintoísta',
		'poi:temple': 'Lugar de culto',
		'poi:place_of_worship': 'Lugar de culto',
		'poi:monastery': 'Monasterio',
		'poi:cemetery': 'Cementerio',
		'poi:sports_centre': 'Centro deportivo',
		'poi:stadium': 'Estadio',
		'poi:fitness_station': 'Gimnasio, estación de ejercicios',
		'poi:golf': 'Campo de golf, minigolf',
		'poi:climbing': 'Muro o zona de escalada',
		'poi:soccer': 'Cancha de fútbol',
		'poi:american_football': 'Campo de fútbol americano o rugby',
		'poi:basketball': 'Cancha de básquet',
		'poi:volleyball': 'Cancha de vóley',
		'poi:baseball': 'Campo de béisbol',
		'poi:tennis': 'Cancha de tenis',
		'poi:cricket': 'Campo de críquet',
		'poi:hockey': 'Cancha de hockey',
		'poi:ice_rink': 'Pista de hielo',
		'poi:equestrian': 'Equitación',
		'poi:shooting': 'Campo de tiro',
		'poi:skateboard': 'Pista de skate',
		'poi:trampoline': 'Cama elástica',
		'poi:drinking_water': 'Agua potable, manantial',
		'poi:fountain': 'Fuente',
		'poi:watermill': 'Molino de agua',
		'poi:geyser': 'Géiser, aguas termales',
		'poi:swimming': 'Zona de baño, piscina',
		'poi:sailing': 'Vela',
		'poi:surfing': 'Surf',
		'poi:water_ski': 'Esquí acuático',
		'poi:park': 'Parque, parrillas',
		'poi:playground': 'Juegos infantiles',
		'poi:picnic_site': 'Área de pícnic',
		'poi:firepit': 'Fogón',
		'poi:bench': 'Banco para sentarse',
		'poi:shelter': 'Refugio, vivac',
		'poi:guidepost': 'Poste indicador',
		'poi:information': 'Panel informativo, centro de visitantes',
		'poi:hunting_stand': 'Puesto de caza',
		'poi:tree': 'Árbol',
		'poi:gate': 'Portón, barrera',
		'poi:lift_gate': 'Barrera levadiza'
	}
};

export const LEGEND_WORDING: Catalog<LegendWording> = {
	en: { chrome: LEGEND_LOCALES.en!, rows: undefined },
	es: {
		chrome: {
			'LegendControl.Title': 'Leyenda',
			'LegendControl.Label': 'Leyenda',
			'LegendControl.Toggle': 'Mostrar u ocultar la leyenda',
			'LegendControl.Empty': 'No hay nada para mostrar en esta vista',
			'LegendControl.Info': 'Más información',
			'LegendControl.Close': 'Cerrar la leyenda'
		},
		rows: SPANISH_ROWS
	}
};

const PREFIX = '.maplibre-legend-control';

/**
 * Words what the control has drawn. Rows are only ever translated, never set back: the control draws
 * them anew in the provider's English before each call.
 */
export function wordLegend(legend: ParentNode, locale: Locale): void {
	const { chrome, rows } = LEGEND_WORDING[locale];
	const name = (selector: string, text: string, titled = false) => {
		for (const element of legend.querySelectorAll<HTMLElement>(`${PREFIX}${selector}`)) {
			element.setAttribute('aria-label', text);
			if (titled) element.title = text;
		}
	};

	name('-toggle button', chrome['LegendControl.Toggle']);
	name('-panel', chrome['LegendControl.Title']);
	name('-close', chrome['LegendControl.Close'], true);
	name('-info', chrome['LegendControl.Info'], true);
	for (const empty of legend.querySelectorAll(`${PREFIX}-empty`)) {
		empty.textContent = chrome['LegendControl.Empty'];
	}
	if (!rows) {
		return;
	}
	for (const group of legend.querySelectorAll<HTMLElement>(`${PREFIX}-group`)) {
		const text = rows.groups[group.dataset.group ?? ''];
		const heading = group.querySelector(`${PREFIX}-group-name`);
		if (text && heading) heading.textContent = text;
	}
	for (const entry of legend.querySelectorAll<HTMLElement>(`${PREFIX}-entry`)) {
		const text = rows.entries[entry.dataset.key ?? ''];
		// Only the text node: a row's link to more information follows it in the same element.
		const written = entry.querySelector(`${PREFIX}-label`)?.firstChild;
		if (text && written) written.textContent = text;
	}
}
