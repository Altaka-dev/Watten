'use strict';
/*
 * DIE SONGLISTE. Eine Zeile je Lied: Titel | Interpret | Jahr der ersten Veröffentlichung | Genres (mit Leerzeichen getrennt).
 * Genres stehen in public/musikquiz-regeln.js. Die Datei bleibt auf dem Server, damit niemand im Browser spicken kann.
 * Prüfen, ob Deezer zu jedem Lied einen Ausschnitt hat: node musikquiz/pruefen.js
 */
const TEXT = `
Bohemian Rhapsody|Queen|1975|rock
We Will Rock You|Queen|1977|rock
Don't Stop Me Now|Queen|1978|rock
Dancing Queen|ABBA|1976|pop
Mamma Mia|ABBA|1975|pop
Waterloo|ABBA|1974|pop
Gimme! Gimme! Gimme!|ABBA|1979|pop dance
Stayin' Alive|Bee Gees|1977|pop dance
Hotel California|Eagles|1976|rock
Smoke on the Water|Deep Purple|1972|rock
Stairway to Heaven|Led Zeppelin|1971|rock
Highway to Hell|AC/DC|1979|rock
Imagine|John Lennon|1971|pop
Your Song|Elton John|1970|pop
Rocket Man|Elton John|1972|pop
Daddy Cool|Boney M.|1976|pop dance
Rasputin|Boney M.|1978|pop dance
I Will Survive|Gloria Gaynor|1978|pop dance
Y.M.C.A.|Village People|1978|pop dance
September|Earth, Wind & Fire|1978|pop dance
Go Your Own Way|Fleetwood Mac|1976|rock
Dreams|Fleetwood Mac|1977|rock pop
Another Brick in the Wall|Pink Floyd|1979|rock
Wish You Were Here|Pink Floyd|1975|rock
Sweet Home Alabama|Lynyrd Skynyrd|1974|rock
Paranoid|Black Sabbath|1970|rock
Heart of Glass|Blondie|1978|pop rock
Le Freak|Chic|1978|pop dance
Hot Stuff|Donna Summer|1979|pop dance
I Was Made for Lovin' You|KISS|1979|rock
Griechischer Wein|Udo Jürgens|1974|deutsch party
Ein Bett im Kornfeld|Jürgen Drews|1976|deutsch party
Fiesta Mexicana|Rex Gildo|1972|deutsch party
Er gehört zu mir|Marianne Rosenberg|1975|deutsch party
Über den Wolken|Reinhard Mey|1974|deutsch
Billie Jean|Michael Jackson|1982|pop
Beat It|Michael Jackson|1982|pop
Thriller|Michael Jackson|1982|pop
Bad|Michael Jackson|1987|pop
Like a Virgin|Madonna|1984|pop
Like a Prayer|Madonna|1989|pop
Girls Just Want to Have Fun|Cyndi Lauper|1983|pop
Take On Me|a-ha|1984|pop
Sweet Dreams (Are Made of This)|Eurythmics|1983|pop
Africa|Toto|1982|pop rock
Hold the Line|Toto|1978|rock
Livin' on a Prayer|Bon Jovi|1986|rock
You Give Love a Bad Name|Bon Jovi|1986|rock
The Final Countdown|Europe|1986|rock
Sweet Child O' Mine|Guns N' Roses|1987|rock
Paradise City|Guns N' Roses|1987|rock
Thunderstruck|AC/DC|1990|rock
You Shook Me All Night Long|AC/DC|1980|rock
Back in Black|AC/DC|1980|rock
Summer of '69|Bryan Adams|1984|rock
Eye of the Tiger|Survivor|1982|rock
Don't Stop Believin'|Journey|1981|rock
Jump|Van Halen|1983|rock
Every Breath You Take|The Police|1983|rock pop
With or Without You|U2|1987|rock
In the Air Tonight|Phil Collins|1981|pop rock
Tainted Love|Soft Cell|1981|pop
Last Christmas|Wham!|1984|pop
Wake Me Up Before You Go-Go|Wham!|1984|pop
Careless Whisper|George Michael|1984|pop
I Wanna Dance with Somebody|Whitney Houston|1987|pop
Never Gonna Give You Up|Rick Astley|1987|pop dance
Personal Jesus|Depeche Mode|1989|pop rock
Enjoy the Silence|Depeche Mode|1990|pop
Forever Young|Alphaville|1984|pop
Big in Japan|Alphaville|1984|pop
You're My Heart, You're My Soul|Modern Talking|1984|pop dance
Maniac|Michael Sembello|1983|pop
Walk Like an Egyptian|The Bangles|1986|pop
Time After Time|Cyndi Lauper|1984|pop
99 Luftballons|Nena|1983|deutsch pop
Irgendwie, irgendwo, irgendwann|Nena|1984|deutsch pop
Major Tom (Völlig losgelöst)|Peter Schilling|1982|deutsch pop
Rock Me Amadeus|Falco|1985|deutsch pop
Der Kommissar|Falco|1981|deutsch pop
Da Da Da|Trio|1982|deutsch pop
Skandal im Sperrbezirk|Spider Murphy Gang|1981|deutsch party rock
Männer|Herbert Grönemeyer|1984|deutsch
Bochum|Herbert Grönemeyer|1984|deutsch
Hurra, hurra, die Schule brennt|Extrabreit|1980|deutsch rock
Sternenhimmel|Hubert Kah|1982|deutsch pop
Fürstenfeld|S.T.S.|1984|deutsch party
Hier kommt Alex|Die Toten Hosen|1988|deutsch rock
Westerland|Die Ärzte|1988|deutsch rock
Walk This Way|Run-D.M.C.|1986|hiphop rock
Straight Outta Compton|N.W.A|1988|hiphop
Smells Like Teen Spirit|Nirvana|1991|rock
Come as You Are|Nirvana|1991|rock
Enter Sandman|Metallica|1991|rock
Nothing Else Matters|Metallica|1991|rock
Wonderwall|Oasis|1995|rock
Losing My Religion|R.E.M.|1991|rock
Zombie|The Cranberries|1994|rock
Under the Bridge|Red Hot Chili Peppers|1991|rock
Californication|Red Hot Chili Peppers|1999|rock
Creep|Radiohead|1992|rock
Self Esteem|The Offspring|1994|rock
Basket Case|Green Day|1994|rock
All the Small Things|blink-182|1999|rock
Song 2|Blur|1997|rock
Wind of Change|Scorpions|1990|rock
Killing in the Name|Rage Against the Machine|1992|rock
Bitter Sweet Symphony|The Verve|1997|rock
...Baby One More Time|Britney Spears|1998|pop
Wannabe|Spice Girls|1996|pop
I Want It That Way|Backstreet Boys|1999|pop
Everybody (Backstreet's Back)|Backstreet Boys|1997|pop
Barbie Girl|Aqua|1997|pop dance
Believe|Cher|1998|pop dance
Angels|Robbie Williams|1997|pop
My Heart Will Go On|Céline Dion|1997|pop
Genie in a Bottle|Christina Aguilera|1999|pop
Livin' la Vida Loca|Ricky Martin|1999|pop
Macarena|Los del Rio|1993|pop party dance
What Is Love|Haddaway|1993|dance
Rhythm Is a Dancer|SNAP!|1992|dance
The Power|SNAP!|1990|dance
Mr. Vain|Culture Beat|1993|dance
No Limit|2 Unlimited|1993|dance
Blue (Da Ba Dee)|Eiffel 65|1998|dance
Freed from Desire|Gala|1996|dance party
Insomnia|Faithless|1995|dance
Children|Robert Miles|1995|dance
Around the World|Daft Punk|1997|dance
Around the World (La La La La La)|ATC|2000|dance pop
Better Off Alone|Alice Deejay|1998|dance
Hyper Hyper|Scooter|1994|dance
Cotton Eye Joe|Rednex|1994|dance party
Coco Jamboo|Mr. President|1996|dance pop
Gangsta's Paradise|Coolio|1995|hiphop
California Love|2Pac|1995|hiphop
Juicy|The Notorious B.I.G.|1994|hiphop
Still D.R.E.|Dr. Dre|1999|hiphop
My Name Is|Eminem|1999|hiphop
Jump Around|House of Pain|1992|hiphop
Insane in the Brain|Cypress Hill|1993|hiphop
U Can't Touch This|MC Hammer|1990|hiphop
Ice Ice Baby|Vanilla Ice|1990|hiphop
Killing Me Softly With His Song|Fugees|1996|hiphop pop
Die da!?!|Die Fantastischen Vier|1992|deutschrap deutsch
MfG|Die Fantastischen Vier|1999|deutschrap deutsch
Jein|Fettes Brot|1996|deutschrap deutsch
A-N-N-A|Freundeskreis|1997|deutschrap deutsch
Liebes Lied|Absolute Beginner|1998|deutschrap deutsch
Reimemonster|Afrob|1999|deutschrap
Schrei nach Liebe|Die Ärzte|1993|deutsch rock
Männer sind Schweine|Die Ärzte|1998|deutsch rock
Zehn kleine Jägermeister|Die Toten Hosen|1996|deutsch rock party
Engel|Rammstein|1997|deutsch rock
Du hast|Rammstein|1997|deutsch rock
Verdammt, ich lieb' dich|Matthias Reim|1990|deutsch party
Wahnsinn|Wolfgang Petry|1983|deutsch party
Mambo No. 5|Lou Bega|1999|pop party
Lose Yourself|Eminem|2002|hiphop
Without Me|Eminem|2002|hiphop
The Real Slim Shady|Eminem|2000|hiphop
In da Club|50 Cent|2003|hiphop
Candy Shop|50 Cent|2005|hiphop
Hey Ya!|OutKast|2003|hiphop pop
Drop It Like It's Hot|Snoop Dogg|2004|hiphop
Stronger|Kanye West|2007|hiphop
Gold Digger|Kanye West|2005|hiphop
Empire State of Mind|JAY-Z|2009|hiphop
Low|Flo Rida|2007|hiphop dance
Yeah!|Usher|2004|hiphop pop
The Next Episode|Dr. Dre|1999|hiphop
Crazy in Love|Beyoncé|2003|pop
Toxic|Britney Spears|2003|pop
Umbrella|Rihanna|2007|pop
Don't Stop the Music|Rihanna|2007|pop dance
Poker Face|Lady Gaga|2008|pop dance
Bad Romance|Lady Gaga|2009|pop
Hips Don't Lie|Shakira|2005|pop
Whenever, Wherever|Shakira|2001|pop
Can't Get You Out of My Head|Kylie Minogue|2001|pop dance
I Gotta Feeling|The Black Eyed Peas|2009|pop dance
Where Is the Love?|The Black Eyed Peas|2003|pop hiphop
Viva la Vida|Coldplay|2008|pop rock
Clocks|Coldplay|2002|pop rock
Hot N Cold|Katy Perry|2008|pop
I Kissed a Girl|Katy Perry|2008|pop
Apologize|OneRepublic|2006|pop
Rehab|Amy Winehouse|2006|pop
Dragostea din tei|O-Zone|2003|pop dance
Mr. Brightside|The Killers|2003|rock
Seven Nation Army|The White Stripes|2003|rock party
In the End|Linkin Park|2000|rock
Numb|Linkin Park|2003|rock
Bring Me to Life|Evanescence|2003|rock
Last Resort|Papa Roach|2000|rock
Chop Suey!|System of a Down|2001|rock
Toxicity|System of a Down|2001|rock
Boulevard of Broken Dreams|Green Day|2004|rock
How You Remind Me|Nickelback|2001|rock
Sex on Fire|Kings of Leon|2008|rock
Use Somebody|Kings of Leon|2008|rock
Take Me Out|Franz Ferdinand|2004|rock
Complicated|Avril Lavigne|2002|pop rock
Sk8er Boi|Avril Lavigne|2002|rock pop
One More Time|Daft Punk|2000|dance
Satisfaction|Benny Benassi|2002|dance
Call on Me|Eric Prydz|2004|dance
Infinity 2008|Guru Josh Project|2008|dance
Sonne|Rammstein|2001|deutsch rock
Durch den Monsun|Tokio Hotel|2005|deutsch pop rock
Perfekte Welle|Juli|2004|deutsch pop
Nur ein Wort|Wir sind Helden|2005|deutsch pop
Symphonie|Silbermond|2004|deutsch pop
Haus am See|Peter Fox|2008|deutsch
Alles neu|Peter Fox|2008|deutsch deutschrap
Schwarz zu blau|Peter Fox|2008|deutsch
Dickes B|Seeed|2001|deutsch deutschrap
Emanuela|Fettes Brot|2005|deutschrap deutsch
Troy|Die Fantastischen Vier|2004|deutschrap deutsch
Mein Block|Sido|2004|deutschrap
Bilder im Kopf|Sido|2012|deutschrap
Astronaut|Sido|2015|deutschrap deutsch
Dieser Weg|Xavier Naidoo|2005|deutsch
Ein Stern (der deinen Namen trägt)|DJ Ötzi|2007|party deutsch
Anton aus Tirol|Anton feat. DJ Ötzi|1999|party deutsch
Hey Baby|DJ Ötzi|2000|party
Cowboy und Indianer|Olaf Henning|2000|party deutsch
Viva Colonia|Höhner|2003|party deutsch
Hulapalu|Andreas Gabalier|2015|party deutsch
I sing a Liad für di|Andreas Gabalier|2010|party deutsch
Atemlos durch die Nacht|Helene Fischer|2013|party deutsch
Johnny Däpp|Lorenz Büffel|2016|party deutsch
Mama Laudaaa|Almklausi|2018|party deutsch
Layla|DJ Robin|2022|party deutsch
Cordula Grün|Josh.|2018|deutsch party
Brenna tuats guat|Hubert von Goisern|2011|deutsch party
Rolling in the Deep|Adele|2010|pop
Someone Like You|Adele|2011|pop
Hello|Adele|2015|pop
Uptown Funk|Mark Ronson|2014|pop dance
Just the Way You Are|Bruno Mars|2010|pop
Shape of You|Ed Sheeran|2017|pop
Perfect|Ed Sheeran|2017|pop
Thinking Out Loud|Ed Sheeran|2014|pop
Happy|Pharrell Williams|2013|pop
Get Lucky|Daft Punk|2013|pop dance
Blurred Lines|Robin Thicke|2013|pop
Call Me Maybe|Carly Rae Jepsen|2011|pop
Party Rock Anthem|LMFAO|2011|dance pop
Gangnam Style|PSY|2012|pop dance
Somebody That I Used to Know|Gotye|2011|pop
Moves Like Jagger|Maroon 5|2011|pop
Shake It Off|Taylor Swift|2014|pop
Blank Space|Taylor Swift|2014|pop
Firework|Katy Perry|2010|pop
Royals|Lorde|2013|pop
Take Me to Church|Hozier|2013|pop rock
Bad Guy|Billie Eilish|2019|pop
Someone You Loved|Lewis Capaldi|2018|pop
Señorita|Shawn Mendes|2019|pop
Despacito|Luis Fonsi|2017|pop dance
Chandelier|Sia|2014|pop
Radioactive|Imagine Dragons|2012|rock
Believer|Imagine Dragons|2017|rock
Do I Wanna Know?|Arctic Monkeys|2013|rock
Ho Hey|The Lumineers|2012|rock pop
Pumped Up Kicks|Foster the People|2010|rock pop
Levels|Avicii|2011|dance
Wake Me Up|Avicii|2013|dance pop
Hey Brother|Avicii|2013|dance pop
Titanium|David Guetta|2011|dance
Animals|Martin Garrix|2013|dance
Lean On|Major Lazer|2015|dance
Waves (Robin Schulz Remix)|Mr. Probz|2014|dance
Sonnentanz|Klangkarussell|2012|dance
Faded|Alan Walker|2015|dance
Closer|The Chainsmokers|2016|dance pop
Thrift Shop|Macklemore & Ryan Lewis|2012|hiphop
Can't Hold Us|Macklemore & Ryan Lewis|2011|hiphop
HUMBLE.|Kendrick Lamar|2017|hiphop
God's Plan|Drake|2018|hiphop
Hotline Bling|Drake|2015|hiphop
SICKO MODE|Travis Scott|2018|hiphop
Black and Yellow|Wiz Khalifa|2010|hiphop
See You Again|Wiz Khalifa|2015|hiphop pop
Old Town Road|Lil Nas X|2018|hiphop
Rockstar|Post Malone|2017|hiphop
Love the Way You Lie|Eminem|2010|hiphop
Easy|Cro|2011|deutschrap deutsch
Traum|Cro|2014|deutschrap deutsch
Whatever|Cro|2013|deutschrap deutsch
Chabos wissen wer der Babo ist|Haftbefehl|2012|deutschrap
Lila Wolken|Marteria|2012|deutschrap deutsch
Kids (2 Finger an den Kopf)|Marteria|2014|deutschrap deutsch
Palmen aus Plastik|Bonez MC|2016|deutschrap
Ohne mein Team|Bonez MC|2016|deutschrap
Was du Liebe nennst|Bausa|2017|deutschrap
Cherry Lady|Capital Bra|2019|deutschrap
Au Revoir|Mark Forster|2014|deutsch pop
Chöre|Mark Forster|2016|deutsch pop
80 Millionen|Max Giesinger|2016|deutsch pop
Auf uns|Andreas Bourani|2014|deutsch pop
Lieblingsmensch|Namika|2015|deutsch pop
Satellite|Lena|2010|pop
Tage wie diese|Die Toten Hosen|2012|deutsch rock
Ein Kompliment|Sportfreunde Stiller|2002|deutsch rock
Applaus, Applaus|Sportfreunde Stiller|2013|deutsch rock
Cello|Udo Lindenberg|1973|deutsch rock
Hinterm Horizont|Udo Lindenberg|1986|deutsch rock
Komet|Udo Lindenberg|2023|deutsch deutschrap pop
Hurra die Welt geht unter|K.I.Z|2015|deutschrap
Maria (I Like It Loud)|Scooter|2003|dance
Blinding Lights|The Weeknd|2019|pop
Save Your Tears|The Weeknd|2020|pop
Watermelon Sugar|Harry Styles|2019|pop
As It Was|Harry Styles|2022|pop
Levitating|Dua Lipa|2020|pop dance
Don't Start Now|Dua Lipa|2019|pop dance
drivers license|Olivia Rodrigo|2021|pop
good 4 u|Olivia Rodrigo|2021|pop rock
Anti-Hero|Taylor Swift|2022|pop
Flowers|Miley Cyrus|2023|pop
Bad Habits|Ed Sheeran|2021|pop
Shivers|Ed Sheeran|2021|pop
Heat Waves|Glass Animals|2020|pop rock
Espresso|Sabrina Carpenter|2024|pop
Birds of a Feather|Billie Eilish|2024|pop
Beautiful Things|Benson Boone|2024|pop rock
Texas Hold 'Em|Beyoncé|2024|pop
Too Sweet|Hozier|2024|pop rock
A Bar Song (Tipsy)|Shaboozey|2024|hiphop pop
APT.|ROSÉ|2024|pop
Beggin'|Måneskin|2017|rock
I Wanna Be Your Slave|Måneskin|2021|rock
Stargazing|Myles Smith|2024|pop
Unholy|Sam Smith|2022|pop dance
I'm Good (Blue)|David Guetta|2022|dance
Roses (Imanbek Remix)|SAINt JHN|2019|dance
Where Are You Now|Lost Frequencies|2021|dance
Escapism.|RAYE|2022|pop
The Business|Tiësto|2020|dance
Head & Heart|Joel Corry|2020|dance
Miracle|Calvin Harris|2023|dance
Prada|cassö|2023|dance
WAP|Cardi B|2020|hiphop
The Box|Roddy Ricch|2019|hiphop
INDUSTRY BABY|Lil Nas X|2021|hiphop
First Class|Jack Harlow|2022|hiphop
Not Like Us|Kendrick Lamar|2024|hiphop
Houdini|Eminem|2024|hiphop
Paint the Town Red|Doja Cat|2023|hiphop pop
Roller|Apache 207|2019|deutschrap
Fame|Apache 207|2020|deutschrap
Wieso tust du dir das an?|Apache 207|2019|deutschrap
Zukunft Pink|Peter Fox|2022|deutsch deutschrap
Bauch Beine Po|Shirin David|2024|deutschrap pop
Lieben wir|Shirin David|2021|deutschrap pop
Friesenjung|Ski Aggu|2023|deutschrap party
Wildberry Lillet|Nina Chuba|2022|deutsch deutschrap pop
Mangos mit Chili|Nina Chuba|2023|deutsch deutschrap pop
Beautiful Girl|Luciano|2022|deutschrap
Airwaves|Pashanim|2020|deutschrap
`;

const LIEDER = TEXT.trim().split('\n').map((z) => {
  const [titel, interpret, jahr, genres] = z.split('|').map((x) => x.trim());
  return { id: `${titel}|${interpret}`, titel, interpret, jahr: Number(jahr), genres: genres.split(' ') };
});

module.exports = { LIEDER };
