// Name pools matched to where a practice comes from, so a washi maker is not called "Bob".
const POOLS = {
  japan: "Haruto Yui Sora Ren Aoi Hina Kaito Mei Riku Akari Sota Yuna Takumi Emi Daichi Noa Kenji Sakura Hiroshi Michiko Kazu Tomoko Isamu Fumiko Yoshi Chiyo Kenta Nanami Shun Aya".split(" "),
  china: "Wei Mei Jun Lan Hao Xiu Chen Ying Bo Lin Tao Fang Ming Hua Jie Qing Rui Yan Zhen Li Kai Ning Bao Yue Shan Ping An Lei Xin Hong".split(" "),
  korea: "Minjun Seoyeon Jiho Haeun Doyun Jiwoo Hyun Soojin Taeyang Eunji Joon Hana Sungmin Yerin Dongha Mira Jaewon Bora Kyung Nari".split(" "),
  southasia: "Aarav Priya Rohan Ananya Arjun Meera Kabir Isha Vikram Lakshmi Dev Kavya Ravi Asha Sanjay Nila Imran Farah Tenzin Pema Suresh Gita Amir Sana Nikhil Radha Bilal Tara Hari Devi".split(" "),
  seasia: "Arif Siti Budi Dewi Anh Linh Minh Mai Somchai Malee Rizal Ayu Thanh Hoa Kiet Nuri Bayani Maya Joko Intan Dara Sokha Vanna Lan Tuan".split(" "),
  mideast: "Omar Layla Yusuf Amira Karim Noor Hassan Zahra Tariq Yasmin Emre Elif Darius Shirin Samir Leila Kemal Aylin Rami Hiba Faris Dalia Cyrus Mina Selim Zeynep Nabil Rania Idris Soraya".split(" "),
  westafrica: "Kwame Ama Kofi Abena Chidi Ngozi Tunde Folake Moussa Aminata Kojo Efua Ade Yaa Ousmane Fatou Emeka Adaeze Seydou Awa Kwesi Akosua Bayo Nkechi Ibrahima Mariama".split(" "),
  eastafrica: "Juma Amani Baraka Neema Tesfaye Selam Kamau Wanjiru Musa Zawadi Abebe Hana Otieno Achieng Jabari Imani Dawit Mekdes Omondi Nia Haile Saba Kato Asha".split(" "),
  southafrica: "Thabo Lerato Sipho Naledi Themba Zanele Kagiso Palesa Bongani Ayanda Tendai Rudo Lwazi Nomsa Tumelo Dineo Mandla Zodwa".split(" "),
  northeu: "Erik Astrid Lars Ingrid Sven Freya Olav Sigrid Nils Saga Bjorn Linnea Aksel Maja Eino Aino Leif Tove Halvard Signe".split(" "),
  westeu: "Thomas Claire Oliver Alice Henry Rose Lucas Emma Hugo Chloe Felix Ines Arthur Lena Jonas Clara Finn Ada Theo Elsie Owen Nora Rory Maeve Callum Isla Pieter Anouk Matthias Greta".split(" "),
  southeu: "Marco Giulia Luca Sofia Pablo Lucia Diego Carmen Nikos Eleni Joao Beatriz Matteo Chiara Andres Rosa Dimitri Ioanna Tiago Ines Paolo Elena Javier Marta".split(" "),
  easteu: "Ivan Olga Pavel Anya Tomasz Zofia Milan Jana Dmitri Katya Andrei Irina Marek Hana Bogdan Vesna Luka Mila Stefan Daria Viktor Zora".split(" "),
  latam: "Mateo Valentina Santiago Camila Diego Lucia Joaquin Paula Rafael Gabriela Emilio Ximena Tomas Renata Carlos Ana Luis Rosa Miguel Elena Andres Pilar Bruno Luana Thiago Jurema".split(" "),
  oceania: "Tane Aroha Manaia Mere Sione Mele Kai Leilani Tama Losa Ariki Hine Viliami Ana Keoni Malia Rangi Moana Tevita Sefa".split(" "),
  centralasia: "Bat Sarnai Temur Aigerim Nurlan Gulnara Erlan Dana Bolat Ainur Ganbold Oyun Timur Madina Arman Zarina Erdene Saule Askar Aisulu".split(" "),
  north_am: "Sam Jordan Riley Avery Casey Morgan Hazel Wyatt June Eli Ruby Jesse Willa Cody Daisy Hank Lucy Wes Opal Gus Mabel Abe Iris Dale Nell".split(" "),
};
const ALL = Object.values(POOLS).flat();

const RULES = [
  [/japan|okinawa|ainu/i, "japan"], [/china|chinese|tibet|taiwan|hong kong|uyghur/i, "china"], [/korea/i, "korea"],
  [/india|pakistan|bangladesh|nepal|sri lanka|bhutan|kashmir|punjab|bengal|kerala|tamil|rajasthan|gujarat/i, "southasia"],
  [/indonesia|philippin|thai|vietnam|malays|cambodia|laos|myanmar|burma|bali|java|borneo|singapore/i, "seasia"],
  [/arab|iran|persia|turk|syria|leban|iraq|egypt|morocc|tunisia|algeria|oman|yemen|saudi|jordan|palestin|israel|maghreb|berber|bedouin|azerbaijan|armenia|georgia|kurd|afghan/i, "mideast"],
  [/ghana|nigeria|senegal|mali|ivory|côte|cote|burkina|guinea|sierra|liberia|togo|benin|niger|gambia|cameroon|yoruba|ashanti|west africa/i, "westafrica"],
  [/kenya|ethiopia|tanzania|uganda|rwanda|somalia|eritrea|sudan|maasai|swahili|madagascar|east africa/i, "eastafrica"],
  [/south africa|zimbabwe|botswana|namibia|zambia|mozambique|lesotho|eswatini|malawi|angola|zulu|xhosa|southern africa|congo/i, "southafrica"],
  [/norw|swed|denmark|danish|finland|finn|iceland|sami|scandinav|nordic|faroe/i, "northeu"],
  [/brit|england|english|scot|wales|welsh|ireland|irish|france|french|german|nether|dutch|belgi|austria|switz|swiss|luxem|cornwall|europe/i, "westeu"],
  [/ital|spain|spanish|portug|greece|greek|malta|cyprus|sardin|sicil|catalon|basque|croatia/i, "southeu"],
  [/poland|polish|russia|ukrain|czech|slovak|hungar|romania|bulgar|serbia|bosnia|sloven|macedon|albania|baltic|lithuan|latvia|eston|belarus|balkan|moldova/i, "easteu"],
  [/mexic|peru|brazil|argentin|chile|colombia|bolivia|ecuador|guatemala|cuba|venezuel|andes|andean|caribbean|latin|paraguay|uruguay|honduras|nicaragua|panama|costa rica|haiti|dominican|puerto/i, "latam"],
  [/maori|new zealand|aotearoa|tonga|samoa|fiji|hawai|polynes|melanes|micrones|papua|australia|aborig|pacific|vanuatu|tahiti/i, "oceania"],
  [/mongol|kazakh|kyrgyz|uzbek|tajik|turkmen|central asia|siberia|tuva|altai/i, "centralasia"],
  [/usa|united states|america|canada|appalach|navajo|inuit|cherokee|lakota|hopi|alaska/i, "north_am"],
];

export function poolFor(origin) {
  if (origin) for (const [re, k] of RULES) if (re.test(origin)) return POOLS[k];
  return ALL;
}
export function nameFor(origin, r) {
  const p = poolFor(origin);
  return p[Math.floor(r * p.length) % p.length];
}
// a name nobody else in the same village already has (falls back to the world pool, then numbers)
export function uniqueName(origin, r, used) {
  const p = poolFor(origin);
  const start = Math.floor(r * p.length) % p.length;
  for (let k = 0; k < p.length; k++) { const n = p[(start + k) % p.length]; if (!used.has(n)) { used.add(n); return n; } }
  const s2 = Math.floor(r * ALL.length) % ALL.length;
  for (let k = 0; k < ALL.length; k++) { const n = ALL[(s2 + k * 7) % ALL.length]; if (!used.has(n)) { used.add(n); return n; } }
  return p[start];
}
export const ANY_NAMES = ALL;
