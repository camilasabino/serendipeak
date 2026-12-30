import type { Catalog } from '../i18n/catalog';
import { PAGE_COPY } from '../mountain-page/pageCopy';

export const ABOUT_PATH = '/about';

export const BEHIND_AUTHOR = 'Camila Sabino';

export const RELIEF_SOURCE = 'Mapterhorn';

export const SKY_BOX_SOURCE = 'NASA Scientific Visualization Studio';

export const SKY_BOX_SOURCE_URL = 'https://svs.gsfc.nasa.gov/3572/';

export interface Feature {
	name: string;
	description: string;
}

export interface BehindPhoto {
	src: string;
	srcSet: string;
	width: number;
	height: number;
	alt: string;
}

export interface AboutCopy {
	title: string;
	description: string;
	eyebrow: string;
	heading: string;
	lede: readonly string[];
	todayAction: string;
	atlasAction: string;
	experienceHeading: string;
	experience: readonly Feature[];
	loveHeading: string;
	love: readonly string[];
	behindEyebrow: string;
	behindHeading: string;
	/** The paragraph that names the author links the name. */
	behind: readonly string[];
	photos: readonly BehindPhoto[];
	creditsLabel: string;
	/** Contains RELIEF_SOURCE, which the page links. */
	reliefCredit: string;
	/** Contains SKY_BOX_SOURCE, which the page links. */
	skyBoxCredit: string;
}

function behindPhoto(name: string, alt: string): BehindPhoto {
	const widths = [360, 540, 720, 1080];

	return {
		src: `/about/${name}-540.webp`,
		srcSet: widths.map((w) => `/about/${name}-${w}.webp ${w}w`).join(', '),
		width: 540,
		height: 720,
		alt
	};
}

function behindPhotos(alts: readonly [string, string, string]): readonly BehindPhoto[] {
	const [glacier, camp, summit] = alts;

	return [
		behindPhoto('camila-glacier-trail', glacier),
		behindPhoto('camila-high-camp-sunset', camp),
		behindPhoto('camila-aconcagua-summit', summit)
	];
}

export const ABOUT_COPY: Catalog<AboutCopy> = {
	en: {
		title: 'About SerendiPeak — Our Story',
		description:
			'SerendiPeak is a personal project by Camila Sabino for discovering mountains: a new peak every day, real photography, 3D terrain and topographic maps.',
		eyebrow: 'About SerendiPeak',
		heading: PAGE_COPY.en.tagline,
		lede: [
			"From familiar summits to places you've never heard of, there's a whole world of mountains to discover.",
			'SerendiPeak brings a different mountain into focus every day. Explore its landscape in 3D or on a topographic map, see real photographs, and discover where it rises. Then follow your curiosity to mountains across the globe.'
		],
		todayAction: "See today's mountain",
		atlasAction: 'Explore the atlas',
		experienceHeading: 'Discover. Explore. Wander.',
		experience: [
			{
				name: 'One mountain each day',
				description:
					'Every day, SerendiPeak features a different mountain, the same one for everyone. Spend a moment with it, look back at earlier discoveries, or travel to another whenever you feel like it.'
			},
			{
				name: 'See the landscape differently',
				description:
					'Start from a viewpoint chosen for each mountain and move through its terrain in 3D, even circling the summit. Then switch to a topographic map to read its contours, relief and glaciers from above, find the coordinates of any spot, or trace a path point by point to estimate the distance. Either way, a mountain points to others nearby, so one discovery leads to the next.'
			},
			{
				name: "A world beyond today's mountain",
				description:
					"The Atlas puts the whole collection on one globe or one topo map. Browse by country, mountain range, or elevation, or search for a name, and find your way to peaks you didn't know existed."
			}
		],
		loveHeading: 'For the love of mountains',
		love: [
			'Some mountains are famous. Others are rarely heard of. Each has its own landscape, geography, and place in the world.',
			"SerendiPeak is for mountaineers, explorers, travelers, and anyone drawn to mountains. Whether you've stood on a summit or simply wondered about a distant peak, there's always another mountain worth a closer look."
		],
		behindEyebrow: 'Behind SerendiPeak',
		behindHeading: 'Where two passions meet.',
		behind: [
			`I'm ${BEHIND_AUTHOR}, a software engineer, mountaineer, and trail runner, currently studying to become a mountain guide. The mountains have become an important part of my life and the way I see the world.`,
			"For me, being in the mountains is about more than reaching a summit. It's about discovering new places, embracing challenges, learning to be patient, and finding a different perspective along the way. Every mountain has something to teach, and every journey leaves something behind.",
			"SerendiPeak brings together two things I love: building with technology and exploring the mountains. I created it as a way to share that curiosity and invite others to discover the landscapes, geography, and stories behind the world's peaks."
		],
		photos: behindPhotos([
			'Camila smiling in a green fleece and orange cap, standing on rocky ground below a wall of glacier ice.',
			'Camila in a blue down jacket and orange beanie, sitting on a rock at high camp and looking out over a valley under a pink sunset sky.',
			'Camila in a turquoise jacket and blue helmet on the summit of Aconcagua, next to the summit sign and a pole hung with prayer flags.'
		]),
		creditsLabel: 'Credits',
		reliefCredit: `Mountain drawings and profiles: made for SerendiPeak from the ${RELIEF_SOURCE} terrain model.`,
		skyBoxCredit: `Stars in the 3D sky: star map from the ${SKY_BOX_SOURCE} (Tycho and Hipparcos catalogues), distributed with CesiumJS and adapted to WebP.`
	},
	es: {
		title: 'Acerca de SerendiPeak — Nuestra historia',
		description:
			'SerendiPeak es un proyecto personal de Camila Sabino para descubrir montañas: una cumbre nueva cada día, fotografías reales, terreno 3D y mapas topográficos.',
		eyebrow: 'Acerca de SerendiPeak',
		heading: PAGE_COPY.es.tagline,
		lede: [
			'Desde cumbres conocidas hasta lugares de los que quizá nunca hayas oído hablar, hay todo un mundo de montañas por descubrir.',
			'Cada día, SerendiPeak pone el foco en una montaña distinta. Explora su paisaje en 3D o en un mapa topográfico, mira fotografías reales y descubre dónde se alza. Después, deja que la curiosidad te lleve a montañas de todo el planeta.'
		],
		todayAction: 'Ver la montaña de hoy',
		atlasAction: 'Explorar el atlas',
		experienceHeading: 'Descubrir. Explorar. Recorrer.',
		experience: [
			{
				name: 'Una montaña cada día',
				description:
					'Cada día, SerendiPeak destaca una montaña distinta, la misma para todo el mundo. Dedícale un momento, repasa descubrimientos anteriores o viaja a otra cuando quieras.'
			},
			{
				name: 'Otra forma de ver el paisaje',
				description:
					'Empieza desde un punto de vista elegido para cada montaña y recorre su terreno en 3D, incluso rodeando la cumbre. Luego, cambia al mapa topográfico para leer desde arriba sus curvas de nivel, su relieve y sus glaciares, consultar las coordenadas de cualquier punto o trazar un recorrido punto por punto y estimar la distancia. En ambos casos, cada montaña señala otras cercanas, así que un descubrimiento lleva al siguiente.'
			},
			{
				name: 'Un mundo más allá de la montaña de hoy',
				description:
					'El Atlas reúne toda la colección en un mismo globo o mapa topográfico. Explora por país, cordillera o altitud, o busca por nombre, y llega a cumbres que no sabías que existían.'
			}
		],
		loveHeading: 'Por amor a las montañas',
		love: [
			'Algunas montañas son famosas. De otras casi nunca se habla. Cada una tiene su propio paisaje, su geografía y su lugar en el mundo.',
			'SerendiPeak es para montañistas, exploradores, viajeros y cualquier persona que sienta la atracción de las montañas. Tanto si has pisado una cumbre como si solo te has preguntado cómo será un pico lejano, siempre hay otra montaña que merece una mirada más atenta.'
		],
		behindEyebrow: 'Detrás de SerendiPeak',
		behindHeading: 'Donde se encuentran dos pasiones.',
		behind: [
			`Soy ${BEHIND_AUTHOR}, ingeniera de software, montañista y corredora de trail running. Actualmente estudio para ser guía de montaña. Las montañas se han convertido en una parte importante de mi vida y de mi forma de ver el mundo.`,
			'Para mí, estar en la montaña es mucho más que alcanzar una cumbre. Es descubrir lugares nuevos, aceptar desafíos, aprender a tener paciencia y encontrar una perspectiva distinta en el camino. Cada montaña tiene algo que enseñar y cada travesía deja huella.',
			'SerendiPeak une dos cosas que amo: crear con tecnología y explorar las montañas. Lo creé como una forma de compartir esa curiosidad e invitar a otras personas a descubrir los paisajes, la geografía y las historias detrás de las cumbres del mundo.'
		],
		photos: behindPhotos([
			'Camila sonríe, con un forro polar verde y una gorra naranja, de pie sobre terreno rocoso al pie de una pared de hielo glaciar.',
			'Camila, con una chaqueta de plumas azul y un gorro naranja, sentada sobre una roca en un campamento de altura, contempla un valle bajo el cielo rosado del atardecer.',
			'Camila, con una chaqueta turquesa y un casco azul, en la cumbre del Aconcagua, junto al cartel de la cima y un poste con banderas de oración.'
		]),
		creditsLabel: 'Créditos',
		reliefCredit: `Dibujos y perfiles de las montañas: hechos para SerendiPeak a partir del modelo de terreno de ${RELIEF_SOURCE}.`,
		skyBoxCredit: `Estrellas del cielo 3D: mapa estelar del ${SKY_BOX_SOURCE} (catálogos Tycho e Hipparcos), distribuido con CesiumJS y adaptado a WebP.`
	}
};
