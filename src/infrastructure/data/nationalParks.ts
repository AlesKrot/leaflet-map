import type { NationalPark } from '../../domain/entities/NationalPark'

// Official park names: Annex to the Nature Conservation Act (ELI, Dz.U. 2024 poz. 1478).
export const nationalParks: NationalPark[] = [
  { id: 'babia-gora', boundaryId: 'PL.ZIPOP.1393.PN.19', name: 'Babiogórski Park Narodowy', category: 'national', voivodeships: ['Małopolskie'], description: 'Beskidzkie piętra roślinności, hale i rozległe widoki z masywu Babiej Góry.' },
  { id: 'bialowieza', boundaryId: 'PL.ZIPOP.1393.PN.8', name: 'Białowieski Park Narodowy', category: 'national', voivodeships: ['Podlaskie'], description: 'Fragment Puszczy Białowieskiej z naturalnym lasem i ostoją żubra.' },
  { id: 'biebrza', boundaryId: 'PL.ZIPOP.1393.PN.22', name: 'Biebrzański Park Narodowy', category: 'national', voivodeships: ['Podlaskie'], description: 'Rozległe mokradła doliny Biebrzy — torfowiska, rozlewiska i siedliska ptaków.' },
  { id: 'bieszczady', boundaryId: 'PL.ZIPOP.1393.PN.7', name: 'Bieszczadzki Park Narodowy', category: 'national', voivodeships: ['Podkarpackie'], description: 'Połoniny, bukowe lasy i górskie doliny w sercu Bieszczadów.' },
  { id: 'bory-tucholskie', boundaryId: 'PL.ZIPOP.1393.PN.3', name: 'Park Narodowy „Bory Tucholskie”', category: 'national', voivodeships: ['Pomorskie'], description: 'Bory sosnowe, jeziora i polodowcowe formy Pojezierza Tucholskiego.' },
  { id: 'drawa', boundaryId: 'PL.ZIPOP.1393.PN.18', name: 'Drawieński Park Narodowy', category: 'national', voivodeships: ['Lubuskie', 'Wielkopolskie', 'Zachodniopomorskie'], description: 'Leśny krajobraz z rzeką Drawą, jej doliną i otaczającymi ją jeziorami.' },
  { id: 'gorce', boundaryId: 'PL.ZIPOP.1393.PN.21', name: 'Gorczański Park Narodowy', category: 'national', voivodeships: ['Małopolskie'], description: 'Lasy regla i górskie polany na stokach Gorców, z Turbaczem w centrum pasma.' },
  { id: 'gory-stolowe', boundaryId: 'PL.ZIPOP.1393.PN.15', name: 'Park Narodowy Gór Stołowych', category: 'national', voivodeships: ['Dolnośląskie'], description: 'Piaskowcowe labirynty skalne Szczelińca Wielkiego i Błędnych Skał.' },
  { id: 'kampinos', boundaryId: 'PL.ZIPOP.1393.PN.9', name: 'Kampinoski Park Narodowy', category: 'national', voivodeships: ['Mazowieckie'], description: 'Mozaika śródlądowych wydm, bagien i lasów na skraju Warszawy.' },
  { id: 'karkonosze', boundaryId: 'PL.ZIPOP.1393.PN.11', name: 'Karkonoski Park Narodowy', category: 'national', voivodeships: ['Dolnośląskie'], description: 'Górskie kotły polodowcowe, wodospady i piętra roślinne Karkonoszy.' },
  { id: 'magura', boundaryId: 'PL.ZIPOP.1393.PN.16', name: 'Magurski Park Narodowy', category: 'national', voivodeships: ['Małopolskie', 'Podkarpackie'], description: 'Zalesione pasma Beskidu Niskiego i doliny dawnej Łemkowszczyzny.' },
  { id: 'narwia', boundaryId: 'PL.ZIPOP.1393.PN.10', name: 'Narwiański Park Narodowy', category: 'national', voivodeships: ['Podlaskie'], description: 'Bagienna dolina Narwi z rozgałęzionym korytem i bogatym światem ptaków.' },
  { id: 'ojcow', boundaryId: 'PL.ZIPOP.1393.PN.1', name: 'Ojcowski Park Narodowy', category: 'national', voivodeships: ['Małopolskie'], description: 'Wapienne doliny, jaskinie i ostańce Jury Krakowsko-Częstochowskiej.' },
  { id: 'pieniny', boundaryId: 'PL.ZIPOP.1393.PN.5', name: 'Pieniński Park Narodowy', category: 'national', voivodeships: ['Małopolskie'], description: 'Przełom Dunajca, wapienne szczyty Trzech Koron i Sokolica.' },
  { id: 'polesie', boundaryId: 'PL.ZIPOP.1393.PN.12', name: 'Poleski Park Narodowy', category: 'national', voivodeships: ['Lubelskie'], description: 'Torfowiska, jeziora i mokradła Polesia, będące ostoją wielu gatunków ptaków.' },
  { id: 'roztocze', boundaryId: 'PL.ZIPOP.1393.PN.17', name: 'Roztoczański Park Narodowy', category: 'national', voivodeships: ['Lubelskie'], description: 'Leśne wzgórza Roztocza, doliny i źródliskowe rzeki.' },
  { id: 'slowinski', boundaryId: 'PL.ZIPOP.1393.PN.24', name: 'Słowiński Park Narodowy', category: 'national', voivodeships: ['Pomorskie'], description: 'Ruchome wydmy, jeziora przybrzeżne i nadmorski krajobraz Bałtyku.' },
  { id: 'swietokrzyski', boundaryId: 'PL.ZIPOP.1393.PN.6', name: 'Świętokrzyski Park Narodowy', category: 'national', voivodeships: ['Świętokrzyskie'], description: 'Gołoborza i jodłowo-bukowe lasy na najstarszych pasmach Gór Świętokrzyskich.' },
  { id: 'tatry', boundaryId: 'PL.ZIPOP.1393.PN.14', name: 'Tatrzański Park Narodowy', category: 'national', voivodeships: ['Małopolskie'], description: 'Alpejski krajobraz Tatr: wysokie szczyty, doliny, jeziora i piętra roślinne.' },
  { id: 'ujscie-warty', boundaryId: 'PL.ZIPOP.1393.PN.23', name: 'Park Narodowy „Ujście Warty”', category: 'national', voivodeships: ['Lubuskie', 'Zachodniopomorskie'], description: 'Rozlewiska u ujścia Warty do Odry i ważna ostoja ptaków wodno-błotnych.' },
  { id: 'wielkopolska', boundaryId: 'PL.ZIPOP.1393.PN.20', name: 'Wielkopolski Park Narodowy', category: 'national', voivodeships: ['Wielkopolskie'], description: 'Jeziora, rynny i wzgórza ukształtowane przez ostatnie zlodowacenie.' },
  { id: 'wigry', boundaryId: 'PL.ZIPOP.1393.PN.2', name: 'Wigierski Park Narodowy', category: 'national', voivodeships: ['Podlaskie'], description: 'Jezioro Wigry, polodowcowe krajobrazy i lasy Suwalszczyzny.' },
  { id: 'wolinski', boundaryId: 'PL.ZIPOP.1393.PN.4', name: 'Woliński Park Narodowy', category: 'national', voivodeships: ['Zachodniopomorskie'], description: 'Klify Bałtyku, buczyny i jeziora na wyspie Wolin.' },
]

export const starterRoutes = [
  { id: 'morskie-oko', parkId: 'tatry', name: 'Morskie Oko' },
  { id: 'koscieliska', parkId: 'tatry', name: 'Dolina Kościeliska' },
  { id: 'chocholowska', parkId: 'tatry', name: 'Dolina Chochołowska' },
]
