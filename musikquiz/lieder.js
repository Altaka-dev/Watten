'use strict';
/*
 * DIE SONGLISTE, nach Jahren sortiert. „# 1975“ gilt für alle Zeilen darunter, bis das nächste Jahr kommt.
 * Eine Zeile je Lied: Titel | Interpret | Genres und Bekanntheit, zum Beispiel „pr1“.
 *   Genres: p Pop, r Rock, h Hip-Hop, D Deutschrap, d Deutsch, t Dance, w Party und Wiesn
 *   Bekanntheit: 1 kennt fast jeder, 2 kennen viele, 3 für Kenner
 * Die Datei bleibt auf dem Server, damit niemand im Browser spicken kann.
 * Prüfen, ob Deezer zu jedem Lied einen Ausschnitt hat: node musikquiz/pruefen.js
 */
const TEXT = String.raw`
# 1954
Rock Around the Clock|Bill Haley & His Comets|r1
Mr. Sandman|The Chordettes|p2
# 1955
Maybellene|Chuck Berry|r3
Tutti Frutti|Little Richard|r1
Only You (And You Alone)|The Platters|p2
# 1956
Que Sera, Sera|Doris Day|p1
Blue Suede Shoes|Elvis Presley|r2
Heartbreak Hotel|Elvis Presley|r2
Hound Dog|Elvis Presley|r1
Love Me Tender|Elvis Presley|p1
Blueberry Hill|Fats Domino|p2
Heimweh|Freddy Quinn|dw3
Be-Bop-A-Lula|Gene Vincent|r3
I Walk the Line|Johnny Cash|r2
# 1957
That'll Be the Day|Buddy Holly|r3
All Shook Up|Elvis Presley|r2
Jailhouse Rock|Elvis Presley|r1
Banana Boat (Day-O)|Harry Belafonte|p1
Great Balls of Fire|Jerry Lee Lewis|r1
Diana|Paul Anka|p2
Bye Bye Love|The Everly Brothers|p3
# 1958
Johnny B. Goode|Chuck Berry|r1
Volare (Nel blu, dipinto di blu)|Domenico Modugno|pw2
Summertime Blues|Eddie Cochran|r3
Fever|Peggy Lee|p2
La Bamba|Ritchie Valens|r2
Tequila|The Champs|p1
All I Have to Do Is Dream|The Everly Brothers|p2
# 1959
Dream Lover|Bobby Darin|p3
Die Gitarre und das Meer|Freddy Quinn|d3
Put Your Head on My Shoulder|Paul Anka|p2
What'd I Say|Ray Charles|p2
# 1960
Ramona|Blue Diamonds|dp3
Itsy Bitsy Teenie Weenie Yellow Polka Dot Bikini|Brian Hyland|p2
The Twist|Chubby Checker|p2
It's Now or Never|Elvis Presley|p2
Only the Lonely|Roy Orbison|p3
Cathy's Clown|The Everly Brothers|p3
# 1961
Stand by Me|Ben E. King|p1
Runaway|Del Shannon|r3
Can't Help Falling in Love|Elvis Presley|p1
Tanze mit mir in den Morgen|Gerhard Wendland|dw3
Weiße Rosen aus Athen|Nana Mouskouri|d2
Crazy|Patsy Cline|p2
Hit the Road Jack|Ray Charles|p1
The Lion Sleeps Tonight|The Tokens|p1
# 1962
Green Onions|Booker T. & The M.G.'s|p3
Ganz Paris träumt von der Liebe|Caterina Valente|d3
Let's Twist Again|Chubby Checker|p1
Zwei kleine Italiener|Conny Froboess|dw2
Misirlou|Dick Dale|r2
Return to Sender|Elvis Presley|p2
The Loco-Motion|Little Eva|p2
Love Me Do|The Beatles|pr2
# 1963
Blowin' in the Wind|Bob Dylan|r1
Junge, komm bald wieder|Freddy Quinn|d2
Ich will 'nen Cowboy als Mann|Gitte Hænning|dw2
Ring of Fire|Johnny Cash|r1
Schuld war nur der Bossa Nova|Manuela|dw2
Surfin' U.S.A.|The Beach Boys|pr1
I Want to Hold Your Hand|The Beatles|pr1
She Loves You|The Beatles|pr1
Twist and Shout|The Beatles|r1
Louie Louie|The Kingsmen|r2
Be My Baby|The Ronettes|p2
Surfin' Bird|The Trashmen|r2
# 1964
Rote Lippen soll man küssen|Cliff Richard|dw2
Dancing in the Street|Martha Reeves & The Vandellas|p3
Downtown|Petula Clark|p2
Oh, Pretty Woman|Roy Orbison|pr1
Liebeskummer lohnt sich nicht|Siw Malmkvist|dw2
The Girl from Ipanema|Stan Getz|p2
House of the Rising Sun|The Animals|r1
A Hard Day's Night|The Beatles|pr2
Can't Buy Me Love|The Beatles|pr2
Under the Boardwalk|The Drifters|p2
You Really Got Me|The Kinks|r2
Baby Love|The Supremes|p2
Where Did Our Love Go|The Supremes|p3
My Girl|The Temptations|p1
# 1965
Like a Rolling Stone|Bob Dylan|r2
Marmor, Stein und Eisen bricht|Drafi Deutscher|dw1
I Got You (I Feel Good)|James Brown|p1
Papa's Got a Brand New Bag|James Brown|p3
Feeling Good|Nina Simone|p1
Wooly Bully|Sam the Sham & The Pharaohs|r3
The Sound of Silence|Simon & Garfunkel|p1
I Got You Babe|Sonny & Cher|p1
Help!|The Beatles|pr1
Ticket to Ride|The Beatles|pr2
Yesterday|The Beatles|p1
Mr. Tambourine Man|The Byrds|r2
California Dreamin'|The Mamas & The Papas|p1
Unchained Melody|The Righteous Brothers|p1
(I Can't Get No) Satisfaction|The Rolling Stones|r1
Get Off of My Cloud|The Rolling Stones|r2
My Generation|The Who|r2
# 1966
Sunny|Bobby Hebb|p2
Strangers in the Night|Frank Sinatra|p1
Hundert Mann und ein Befehl|Freddy Quinn|d3
Black Is Black|Los Bravos|p3
These Boots Are Made for Walkin'|Nancy Sinatra|p1
When a Man Loves a Woman|Percy Sledge|p1
Good Vibrations|The Beach Boys|p1
Eleanor Rigby|The Beatles|p2
Here, There and Everywhere|The Beatles|p3
Yellow Submarine|The Beatles|p1
Sunny Afternoon|The Kinks|r2
Summer in the City|The Lovin' Spoonful|pr2
Monday, Monday|The Mamas & The Papas|p3
I'm a Believer|The Monkees|pr1
Paint It, Black|The Rolling Stones|r1
You Can't Hurry Love|The Supremes|p2
Wild Thing|The Troggs|r1
Merci, Chérie|Udo Jürgens|d1
# 1967
Respect|Aretha Franklin|p1
Massachusetts|Bee Gees|p2
For What It's Worth|Buffalo Springfield|r3
Sunshine of Your Love|Cream|r2
Somebody to Love|Jefferson Airplane|r2
White Rabbit|Jefferson Airplane|r2
Hey Joe|Jimi Hendrix|r2
Purple Haze|Jimi Hendrix|r1
What a Wonderful World|Louis Armstrong|p1
Ain't No Mountain High Enough|Marvin Gaye|p1
A Whiter Shade of Pale|Procol Harum|r1
Soul Man|Sam & Dave|p2
San Francisco (Be Sure to Wear Flowers in Your Hair)|Scott McKenzie|p1
All You Need Is Love|The Beatles|p1
Lucy in the Sky with Diamonds|The Beatles|r2
Penny Lane|The Beatles|p2
Strawberry Fields Forever|The Beatles|r2
Break On Through (To the Other Side)|The Doors|r2
Light My Fire|The Doors|r1
The End|The Doors|r3
Daydream Believer|The Monkees|p2
Nights in White Satin|The Moody Blues|r1
Ruby Tuesday|The Rolling Stones|r2
I'm a Man|The Spencer Davis Group|r3
Brown Eyed Girl|Van Morrison|pr1
# 1968
Words|Bee Gees|p2
Piece of My Heart|Big Brother & The Holding Company|r2
Harlem Shuffle|Bob & Earl|p3
Hush|Deep Purple|r2
Son of a Preacher Man|Dusty Springfield|p1
Du sollst nicht weinen|Heintje|d3
Mama|Heintje|d2
In-A-Gadda-Da-Vida|Iron Butterfly|r3
All Along the Watchtower|Jimi Hendrix|r1
Mighty Quinn|Manfred Mann|pr3
I Heard It Through the Grapevine|Marvin Gaye|p1
Those Were the Days|Mary Hopkin|p2
(Sittin' On) The Dock of the Bay|Otis Redding|p1
Mrs. Robinson|Simon & Garfunkel|p1
Born to Be Wild|Steppenwolf|r1
Hey Jude|The Beatles|p1
While My Guitar Gently Weeps|The Beatles|r2
Jumpin' Jack Flash|The Rolling Stones|r2
Sympathy for the Devil|The Rolling Stones|r1
Delilah|Tom Jones|pw1
# 1969
Raindrops Keep Fallin' on My Head|B.J. Thomas|p1
Bad Moon Rising|Creedence Clearwater Revival|r1
Fortunate Son|Creedence Clearwater Revival|r1
Proud Mary|Creedence Clearwater Revival|r1
Space Oddity|David Bowie|r1
Israelites|Desmond Dekker|p3
Oh Happy Day|Edwin Hawkins Singers|p2
In the Ghetto|Elvis Presley|p1
Suspicious Minds|Elvis Presley|p1
My Way|Frank Sinatra|p1
Heidschi Bumbeidschi|Heintje|d3
Je t'aime... moi non plus|Jane Birkin|p1
Whole Lotta Love|Led Zeppelin|r1
Sweet Caroline|Neil Diamond|pw1
Dein schönstes Geschenk|Roy Black|d3
Venus|Shocking Blue|pr1
The Boxer|Simon & Garfunkel|p2
Sugar, Sugar|The Archies|p1
Come Together|The Beatles|r1
Here Comes the Sun|The Beatles|p1
Something|The Beatles|p2
I Want You Back|The Jackson 5|p1
Gimme Shelter|The Rolling Stones|r1
Honky Tonk Women|The Rolling Stones|r2
Pinball Wizard|The Who|r2
In the Year 2525|Zager & Evans|pr2
# 1970
Ain't No Sunshine|Bill Withers|p1
Iron Man|Black Sabbath|r1
Paranoid|Black Sabbath|r1
War Pigs|Black Sabbath|r2
(They Long to Be) Close to You|Carpenters|p2
Have You Ever Seen the Rain|Creedence Clearwater Revival|r1
Lookin' Out My Back Door|Creedence Clearwater Revival|r2
Black Night|Deep Purple|r2
Child in Time|Deep Purple|r2
Layla|Derek & The Dominos|r1
War|Edwin Starr|p2
Your Song|Elton John|p1
All Right Now|Free|r1
My Sweet Lord|George Harrison|r1
Immigrant Song|Led Zeppelin|r1
Mendocino|Michael Holm|dw2
In the Summertime|Mungo Jerry|pw1
Bridge Over Troubled Water|Simon & Garfunkel|p1
Cecilia|Simon & Garfunkel|p2
El Condor Pasa (If I Could)|Simon & Garfunkel|p2
Let It Be|The Beatles|p1
ABC|The Jackson 5|p2
Lola|The Kinks|r1
# 1971
A Horse with No Name|America|r1
Der Junge mit der Mundharmonika|Bernd Clüver|d3
You've Got a Friend|Carole King|p2
Changes|David Bowie|r2
Life on Mars?|David Bowie|r2
Tiny Dancer|Elton John|p2
Theme from Shaft|Isaac Hayes|p2
Aqualung|Jethro Tull|r3
Take Me Home, Country Roads|John Denver|pw1
Imagine|John Lennon|p1
Black Dog|Led Zeppelin|r1
Stairway to Heaven|Led Zeppelin|r1
What's Going On|Marvin Gaye|p1
Chirpy Chirpy Cheep Cheep|Middle of the Road|pw2
Hier ist ein Mensch|Peter Alexander|d3
Mamy Blue|Pop Tops|p3
Maggie May|Rod Stewart|r2
Schön ist es auf der Welt zu sein|Roy Black|dw1
Riders on the Storm|The Doors|r1
Brown Sugar|The Rolling Stones|r1
Wild Horses|The Rolling Stones|r2
Baba O'Riley|The Who|r1
Won't Get Fooled Again|The Who|r2
# 1972
School's Out|Alice Cooper|r1
Michaela|Bata Illic|dw3
Lean on Me|Bill Withers|p1
You're So Vain|Carly Simon|p2
Es fährt ein Zug nach Nirgendwo|Christian Anders|dw2
Starman|David Bowie|r1
Highway Star|Deep Purple|r2
Smoke on the Water|Deep Purple|r1
Crocodile Rock|Elton John|p2
Rocket Man|Elton John|p1
Popcorn|Hot Butter|p1
Am Tag, als Conny Kramer starb|Juliane Werding|d2
Perfect Day|Lou Reed|r2
Walk on the Wild Side|Lou Reed|r1
Heart of Gold|Neil Young|r1
Fiesta Mexicana|Rex Gildo|dw1
Superstition|Stevie Wonder|p1
Children of the Revolution|T. Rex|r2
Listen to the Music|The Doobie Brothers|r2
Papa Was a Rollin' Stone|The Temptations|p2
Alles klar auf der Andrea Doria|Udo Lindenberg|dr2
Ich hab die Liebe geseh'n|Vicky Leandros|d3
# 1973
Ring Ring|ABBA|p2
Der kleine Prinz|Bernd Clüver|d3
Knockin' on Heaven's Door|Bob Dylan|r1
Immer wieder sonntags|Cindy & Bert|dw1
Jolene|Dolly Parton|p1
Goodbye Yellow Brick Road|Elton John|p1
Nutbush City Limits|Ike & Tina Turner|pr2
Free Bird|Lynyrd Skynyrd|r2
Let Me Be There|Olivia Newton-John|p3
Blue Bayou|Paola|d3
Money|Pink Floyd|r1
Time|Pink Floyd|r2
Killing Me Softly with His Song|Roberta Flack|p1
Cum On Feel the Noize|Slade|r2
Merry Xmas Everybody|Slade|pr2
Higher Ground|Stevie Wonder|p2
You Are the Sunshine of My Life|Stevie Wonder|p2
48 Crash|Suzi Quatro|r2
Can the Can|Suzi Quatro|r2
Angie|The Rolling Stones|r1
The Ballroom Blitz|The Sweet|r2
Cello|Udo Lindenberg|dr1
La Grange|ZZ Top|r2
# 1974
Waterloo|ABBA|p1
Bad Company|Bad Company|r3
Piano Man|Billy Joel|p1
Hooked on a Feeling|Blue Swede|p1
No Woman, No Cry|Bob Marley & The Wailers|p1
Kung Fu Fighting|Carl Douglas|pt1
Rebel Rebel|David Bowie|r2
I Shot the Sheriff|Eric Clapton|r1
Rock Your Baby|George McCrae|pt2
Wenn du denkst du denkst dann denkst du nur du denkst|Juliane Werding|dw3
Autobahn|Kraftwerk|dt2
Lady Marmalade|LaBelle|p2
Sweet Home Alabama|Lynyrd Skynyrd|r1
Schmidtchen Schleicher|Nico Haak|dw3
Killer Queen|Queen|r1
Über den Wolken|Reinhard Mey|d1
Seasons in the Sun|Terry Jacks|p1
Sugar Baby Love|The Rubettes|p2
Fox on the Run|The Sweet|r2
Griechischer Wein|Udo Jürgens|dw1
Theo, wir fahr'n nach Lodz|Vicky Leandros|dw1
# 1975
I'm Not in Love|10cc|p2
Mamma Mia|ABBA|p1
SOS|ABBA|p1
It's a Long Way to the Top (If You Wanna Rock 'n' Roll)|AC/DC|r2
Walk This Way|Aerosmith|r1
Born to Run|Bruce Springsteen|r2
Love to Love You Baby|Donna Summer|pt2
Paloma Blanca|George Baker Selection|pw2
Moviestar|Harpo|pw2
That's the Way (I Like It)|KC & The Sunshine Band|pt1
Kashmir|Led Zeppelin|r2
Er gehört zu mir|Marianne Rosenberg|dw1
50 Ways to Leave Your Lover|Paul Simon|p2
Lady Bump|Penny McLean|pt3
Shine On You Crazy Diamond|Pink Floyd|r2
Wish You Were Here|Pink Floyd|r1
Bohemian Rhapsody|Queen|r1
Sailing|Rod Stewart|p2
Low Rider|War|p2
# 1976
Dancing Queen|ABBA|p1
Fernando|ABBA|p1
Knowing Me, Knowing You|ABBA|p2
Money, Money, Money|ABBA|p1
Dirty Deeds Done Dirt Cheap|AC/DC|r2
You Should Be Dancing|Bee Gees|pt2
(Don't Fear) The Reaper|Blue Öyster Cult|r1
Daddy Cool|Boney M.|pt1
Sunny|Boney M.|pt1
More Than a Feeling|Boston|r1
If You Leave Me Now|Chicago|p2
Hotel California|Eagles|r1
Don't Go Breaking My Heart|Elton John|p1
Go Your Own Way|Fleetwood Mac|r1
Oxygène, Pt. 4|Jean-Michel Jarre|t2
Ein Bett im Kornfeld|Jürgen Drews|dw1
Carry On Wayward Son|Kansas|r2
Und es war Sommer|Peter Maffay|d1
Somebody to Love|Queen|r1
Blitzkrieg Bop|Ramones|r1
Anarchy in the U.K.|Sex Pistols|r2
Living Next Door to Alice|Smokie|prw1
Isn't She Lovely|Stevie Wonder|p1
Sir Duke|Stevie Wonder|p2
The Boys Are Back in Town|Thin Lizzy|r2
Aber bitte mit Sahne|Udo Jürgens|dw1
Play That Funky Music|Wild Cherry|pt1
# 1977
The Name of the Game|ABBA|p2
Whole Lotta Rosie|AC/DC|r2
Yes Sir, I Can Boogie|Baccara|pt1
How Deep Is Your Love|Bee Gees|p1
More Than a Woman|Bee Gees|pt2
Night Fever|Bee Gees|pt1
Stayin' Alive|Bee Gees|pt1
Jamming|Bob Marley & The Wailers|p2
Three Little Birds|Bob Marley & The Wailers|p1
Belfast|Boney M.|pt2
Ma Baker|Boney M.|pt1
Heroes|David Bowie|r1
I Feel Love|Donna Summer|pt1
Cocaine|Eric Clapton|r1
Lay Down Sally|Eric Clapton|r3
Wonderful Tonight|Eric Clapton|r1
Don't Stop|Fleetwood Mac|r2
Dreams|Fleetwood Mac|rp1
The Chain|Fleetwood Mac|r1
Trans Europa Express|Kraftwerk|dt3
Bat Out of Hell|Meat Loaf|r2
Paradise by the Dashboard Light|Meat Loaf|r2
We Are the Champions|Queen|r1
We Will Rock You|Queen|r1
Black Betty|Ram Jam|r1
Hot Legs|Rod Stewart|r3
God Save the Queen|Sex Pistols|r2
Rockin' All Over the World|Status Quo|r1
Psycho Killer|Talking Heads|r2
Mull of Kintyre|Wings|p2
# 1978
Take a Chance on Me|ABBA|p1
Und dabei liebe ich euch beide|Andrea Jürgens|dw3
Heart of Glass|Blondie|pr1
Is This Love|Bob Marley & The Wailers|p1
Rasputin|Boney M.|pt1
Rivers of Babylon|Boney M.|pw1
Got to Be Real|Cheryl Lynn|pt3
Le Freak|Chic|pt1
Sultans of Swing|Dire Straits|r1
September|Earth, Wind & Fire|pt1
Baker Street|Gerry Rafferty|pr1
I Will Survive|Gloria Gaynor|pt1
Summer Nights|John Travolta|p1
You're the One That I Want|John Travolta|p1
Wuthering Heights|Kate Bush|p1
Das Model|Kraftwerk|dt1
Die Roboter|Kraftwerk|dt2
Because the Night|Patti Smith|r1
Don't Stop Me Now|Queen|r1
Lay Your Love on Me|Racey|p3
Da Ya Think I'm Sexy?|Rod Stewart|pt2
Just What I Needed|The Cars|r3
Blame It on the Boogie|The Jacksons|pt1
Roxanne|The Police|r1
Miss You|The Rolling Stones|r2
Hold the Line|Toto|r1
Ain't Talkin' 'bout Love|Van Halen|r3
Macho Man|Village People|ptw2
# 1979
Chiquitita|ABBA|p1
Does Your Mother Know|ABBA|p2
Gimme! Gimme! Gimme!|ABBA|pt1
I Have a Dream|ABBA|p2
Voulez-Vous|ABBA|pt2
Highway to Hell|AC/DC|r1
Knock on Wood|Amii Stewart|pt2
Ring My Bell|Anita Ward|pt2
Highway Song|Blackfoot|r3
Good Times|Chic|pt2
Bad Girls|Donna Summer|pt2
Hot Stuff|Donna Summer|pt1
Dschinghis Khan|Dschinghis Khan|dw1
Moskau|Dschinghis Khan|dw1
Heartache Tonight|Eagles|r3
Are 'Friends' Electric?|Gary Numan|p3
Cars|Gary Numan|p2
Nachts, wenn alles schläft|Howard Carpendale|d3
I Was Made for Lovin' You|KISS|r1
Don't Stop 'Til You Get Enough|Michael Jackson|pt1
Rock with You|Michael Jackson|pt2
So bist du|Peter Maffay|d1
Another Brick in the Wall|Pink Floyd|r1
Comfortably Numb|Pink Floyd|r1
Crazy Little Thing Called Love|Queen|r1
We Are Family|Sister Sledge|pt1
Video Killed the Radio Star|The Buggles|p1
London Calling|The Clash|r1
Boys Don't Cry|The Cure|r1
My Sharona|The Knack|r1
Message in a Bottle|The Police|r1
Walking on the Moon|The Police|r2
Rapper's Delight|The Sugarhill Gang|h1
# 1980
Super Trouper|ABBA|p1
The Winner Takes It All|ABBA|p1
Back in Black|AC/DC|r1
Hells Bells|AC/DC|r1
You Shook Me All Night Long|AC/DC|r1
Call Me|Blondie|pr1
Could You Be Loved|Bob Marley & The Wailers|p1
Redemption Song|Bob Marley & The Wailers|p1
Hungry Heart|Bruce Springsteen|r2
The River|Bruce Springsteen|r1
Upside Down|Diana Ross|pt1
9 to 5|Dolly Parton|p1
I Love a Rainy Night|Eddie Rabbitt|p3
Hurra, hurra, die Schule brennt|Extrabreit|dr1
Matador|Garland Jeffreys|p3
Sun of Jamaica|Goombay Dance Band|pw2
(Just Like) Starting Over|John Lennon|p2
Love Will Tear Us Apart|Joy Division|r1
Breaking the Law|Judas Priest|r1
Living After Midnight|Judas Priest|r2
Celebration|Kool & The Gang|ptw1
Ace of Spades|Motörhead|r1
Hallo Klaus (I wui nur zruck)|Nickerbocker|dw3
Xanadu|Olivia Newton-John|p2
Enola Gay|Orchestral Manoeuvres in the Dark|p1
Crazy Train|Ozzy Osbourne|r1
Another One Bites the Dust|Queen|r1
Santa Maria|Roland Kaiser|dw1
Master Blaster (Jammin')|Stevie Wonder|p2
Once in a Lifetime|Talking Heads|r2
Don't Stand So Close to Me|The Police|r2
Fade to Grey|Visage|p2
# 1981
Lay All Your Love on Me|ABBA|pt1
Just Can't Get Enough|Depeche Mode|p1
Der Mussolini|Deutsch Amerikanische Freundschaft|dt3
Dance Little Bird|Electronica's|w3
Flieger, grüß mir die Sonne|Extrabreit|dr2
Der Kommissar|Falco|dp1
Polonäse Blankenese|Gottlieb Wendehals|dw1
Eisbär|Grauzone|d1
I Love Rock 'n Roll|Joan Jett & The Blackhearts|r1
Don't Stop Believin'|Journey|r1
Bette Davis Eyes|Kim Carnes|p1
Kids in America|Kim Wilde|p1
Computerliebe|Kraftwerk|dt3
Down Under|Men at Work|pr1
Who Can It Be Now?|Men at Work|pr2
Physical|Olivia Newton-John|p1
In the Air Tonight|Phil Collins|pr1
Under Pressure|Queen|r1
Super Freak|Rick James|pt2
Dich zu lieben|Roland Kaiser|dw1
Tainted Love|Soft Cell|p1
Skandal im Sperrbezirk|Spider Murphy Gang|dwr1
Stars on 45|Stars on 45|pt3
Don't You Want Me|The Human League|p1
Every Little Thing She Does Is Magic|The Police|r2
Start Me Up|The Rolling Stones|r1
Ghost Town|The Specials|p3
Vienna|Ultravox|p2
# 1982
Planet Rock|Afrika Bambaataa|ht3
Hard to Say I'm Sorry|Chicago|p2
Do You Really Want to Hurt Me|Culture Club|p1
Come On Eileen|Dexys Midnight Runners|p1
Hungry Like the Wolf|Duran Duran|p1
Rio|Duran Duran|p2
Words|F.R. David|p1
The Message|Grandmaster Flash & The Furious Five|h1
Sternenhimmel|Hubert Kah|dp1
Run to the Hills|Iron Maiden|r1
The Number of the Beast|Iron Maiden|r1
Gloria|Laura Branigan|p1
Our House|Madness|p1
Ich will Spaß|Markus|dp1
Sexual Healing|Marvin Gaye|p1
Beat It|Michael Jackson|p1
Billie Jean|Michael Jackson|p1
Thriller|Michael Jackson|p1
Nur geträumt|Nena|dp1
Ein bißchen Frieden|Nicole|dw1
Ebony and Ivory|Paul McCartney|p2
Major Tom (Völlig losgelöst)|Peter Schilling|dp1
1999|Prince|p2
Dreiklangsdimensionen|Rheingold|d3
Schickeria|Spider Murphy Gang|drw1
Wo bist du|Spider Murphy Gang|dr3
Carbonara|Spliff|dr2
Déjà vu|Spliff|dr3
Eye of the Tiger|Survivor|r1
Eye in the Sky|The Alan Parsons Project|pr2
Rock the Casbah|The Clash|r1
Should I Stay or Should I Go|The Clash|r1
It's Raining Men|The Weather Girls|pt1
Africa|Toto|pr1
Rosanna|Toto|pr1
Da Da Da|Trio|dp1
Resi, i hol di mit mei'm Traktor ab|Wolfgang Fierek|dw2
# 1983
Rebel Yell|Billy Idol|r1
Uptown Girl|Billy Joel|p1
Total Eclipse of the Heart|Bonnie Tyler|pr1
Karma Chameleon|Culture Club|p1
Girls Just Want to Have Fun|Cyndi Lauper|p1
China Girl|David Bowie|p2
Let's Dance|David Bowie|pt1
Modern Love|David Bowie|p2
Holy Diver|Dio|r2
Is There Something I Should Know?|Duran Duran|p3
Codo ...düse im Sauseschritt|DÖF|dp1
Sweet Dreams (Are Made of This)|Eurythmics|p1
Relax|Frankie Goes to Hollywood|pt1
Bruttosozialprodukt|Geier Sturzflug|drw1
Rockit|Herbie Hancock|ht2
Flashdance... What a Feeling|Irene Cara|pt1
Sunshine Reggae|Laid Back|pw1
All Night Long (All Night)|Lionel Richie|p1
Holiday|Madonna|pt2
Kleine Taschenlampe brenn'|Markus|dp1
The Safety Dance|Men Without Hats|p1
Maniac|Michael Sembello|p1
Moonlight Shadow|Mike Oldfield|p1
99 Luftballons|Nena|dp1
Leuchtturm|Nena|dp2
Blue Monday|New Order|t1
Love Is a Battlefield|Pat Benatar|pr2
Say Say Say|Paul McCartney|p2
Cum on Feel the Noize|Quiet Riot|r3
Vamos a la playa|Righeira|pw1
Juliet|Robin Gibb|p3
Gold|Spandau Ballet|p1
True|Spandau Ballet|p2
Every Breath You Take|The Police|rp1
New Year's Day|U2|r2
Sunday Bloody Sunday|U2|r1
Sonderzug nach Pankow|Udo Lindenberg|dr1
Jump|Van Halen|r1
Wahnsinn|Wolfgang Petry|dw1
Owner of a Lonely Heart|Yes|r1
Gimme All Your Lovin'|ZZ Top|r1
Sharp Dressed Man|ZZ Top|r1
# 1984
Take On Me|a-ha|p1
Big in Japan|Alphaville|p1
Forever Young|Alphaville|p1
Do They Know It's Christmas?|Band Aid|p1
Smalltown Boy|Bronski Beat|pt1
Born in the U.S.A.|Bruce Springsteen|r1
Dancing in the Dark|Bruce Springsteen|r1
Summer of '69|Bryan Adams|r1
Time After Time|Cyndi Lauper|p1
You Spin Me Round (Like a Record)|Dead or Alive|pt1
Master and Servant|Depeche Mode|p2
People Are People|Depeche Mode|p1
The Reflex|Duran Duran|p2
The Wild Boys|Duran Duran|p1
I Want to Know What Love Is|Foreigner|r1
The Power of Love|Frankie Goes to Hollywood|p1
Two Tribes|Frankie Goes to Hollywood|pt2
Careless Whisper|George Michael|p1
Alkohol|Herbert Grönemeyer|dr1
Bochum|Herbert Grönemeyer|d1
Flugzeuge im Bauch|Herbert Grönemeyer|d1
Männer|Herbert Grönemeyer|d1
Footloose|Kenny Loggins|p1
1001 Nacht (Zoom!)|Klaus Lage Band|d1
Self Control|Laura Branigan|p1
The NeverEnding Story|Limahl|p1
Hello|Lionel Richie|p1
Like a Virgin|Madonna|p1
Creeping Death|Metallica|r3
Fade to Black|Metallica|r2
For Whom the Bell Tolls|Metallica|r2
You're My Heart, You're My Soul|Modern Talking|pt1
Irgendwie, irgendwo, irgendwann|Nena|dp1
Live Is Life|Opus|prw1
Against All Odds (Take a Look at Me Now)|Phil Collins|p1
Purple Rain|Prince|p1
When Doves Cry|Prince|p1
Hammer to Fall|Queen|r3
I Want to Break Free|Queen|r1
Radio Ga Ga|Queen|r1
Ghostbusters|Ray Parker Jr.|p1
Somebody's Watching Me|Rockwell|p1
Fürstenfeld|S.T.S.|dw1
Großvater|S.T.S.|d2
Rock You Like a Hurricane|Scorpions|r1
Still Loving You|Scorpions|r1
I Just Called to Say I Love You|Stevie Wonder|p1
It's My Life|Talk Talk|p1
Such a Shame|Talk Talk|p1
Shout|Tears for Fears|p1
Private Dancer|Tina Turner|p2
What's Love Got to Do with It|Tina Turner|p1
We're Not Gonna Take It|Twisted Sister|r1
Pride (In the Name of Love)|U2|r1
Panama|Van Halen|r2
Last Christmas|Wham!|p1
Wake Me Up Before You Go-Go|Wham!|p1
# 1985
The Sun Always Shines on T.V.|a-ha|p1
Tarzan Boy|Baltimora|pt1
Slave to Love|Bryan Ferry|p2
Brothers in Arms|Dire Straits|r2
Money for Nothing|Dire Straits|r1
Walk of Life|Dire Straits|r1
A View to a Kill|Duran Duran|p2
Nikita|Elton John|p1
Jeanny|Falco|dp1
Rock Me Amadeus|Falco|dp1
Vienna Calling|Falco|dp2
The Power of Love|Huey Lewis & The News|pr1
Running Up That Hill (A Deal with God)|Kate Bush|p1
Faust auf Faust (Schimanski)|Klaus Lage Band|d2
Into the Groove|Madonna|pt1
Material Girl|Madonna|p1
Cheri, Cheri Lady|Modern Talking|pt1
Broken Wings|Mr. Mister|p2
Maria Magdalena|Sandra|pt1
Alive and Kicking|Simple Minds|pr2
Don't You (Forget About Me)|Simple Minds|pr1
We Built This City|Starship|pr1
Part-Time Lover|Stevie Wonder|p2
Road to Nowhere|Talking Heads|r2
Everybody Wants to Rule the World|Tears for Fears|p1
We Are the World|U.S.A. for Africa|p1
How Will I Know|Whitney Houston|p2
Saving All My Love for You|Whitney Houston|p2
# 1986
Venus|Bananarama|pt1
Livin' on a Prayer|Bon Jovi|r1
Wanted Dead or Alive|Bon Jovi|r2
You Give Love a Bad Name|Bon Jovi|r1
Lady in Red|Chris de Burgh|p1
Midnight Lady|Chris Norman|p1
Notorious|Duran Duran|p3
The Final Countdown|Europe|r1
Kinder an die Macht|Herbert Grönemeyer|d2
You Keep Me Hangin' On|Kim Wilde|p2
Lessons in Love|Level 42|p2
La Isla Bonita|Madonna|p1
Papa Don't Preach|Madonna|p1
Master of Puppets|Metallica|r1
Atlantis Is Calling (S.O.S. for Love)|Modern Talking|pt2
Brother Louie|Modern Talking|pt1
Ohne dich (schlaf' ich heut' Nacht nicht ein)|Münchener Freiheit|dp1
Tausendmal du|Münchener Freiheit|dp2
You Can Call Me Al|Paul Simon|p1
West End Girls|Pet Shop Boys|p1
Sledgehammer|Peter Gabriel|p1
Kiss|Prince|p1
A Kind of Magic|Queen|r1
Friends Will Be Friends|Queen|r2
Who Wants to Live Forever|Queen|r1
Addicted to Love|Robert Palmer|r2
Touch Me (I Want Your Body)|Samantha Fox|pt2
Raining Blood|Slayer|r2
In the Army Now|Status Quo|r1
Walk Like an Egyptian|The Bangles|p1
Don't Leave Me This Way|The Communards|pt1
Eloise|The Damned|r3
Hinterm Horizont|Udo Lindenberg|dr1
# 1987
Heaven Is a Place on Earth|Belinda Carlisle|p1
(I've Had) The Time of My Life|Bill Medley|p1
Mony Mony|Billy Idol|r2
Pour Some Sugar on Me|Def Leppard|r1
Never Let Me Down Again|Depeche Mode|p1
Strangelove|Depeche Mode|p2
Paid in Full|Eric B. & Rakim|h3
Küß die Hand schöne Frau|Erste Allgemeine Verunsicherung|dw1
Faith|George Michael|p1
Paradise City|Guns N' Roses|r1
Sweet Child O' Mine|Guns N' Roses|r1
Welcome to the Jungle|Guns N' Roses|r1
Alone|Heart|r1
Need You Tonight|INXS|r1
Pump Up the Volume|M/A/R/R/S|t2
Bad|Michael Jackson|p1
Man in the Mirror|Michael Jackson|p2
Smooth Criminal|Michael Jackson|p1
The Way You Make Me Feel|Michael Jackson|p2
Always on My Mind|Pet Shop Boys|p1
It's a Sin|Pet Shop Boys|p1
Bring the Noise|Public Enemy|h3
Never Gonna Give You Up|Rick Astley|pt1
Together Forever|Rick Astley|pt1
Whenever You Need Somebody|Rick Astley|p2
Boys (Summertime Love)|Sabrina|pt1
Push It|Salt-N-Pepa|h1
Luka|Suzanne Vega|p2
Tom's Diner|Suzanne Vega|p1
China in Your Hand|T'Pau|p2
I Still Haven't Found What I'm Looking For|U2|r1
Where the Streets Have No Name|U2|r1
With or Without You|U2|r1
Here I Go Again|Whitesnake|r1
Is This Love|Whitesnake|r1
I Wanna Dance with Somebody|Whitney Houston|p1
# 1988
Don't Worry, Be Happy|Bobby McFerrin|p1
Bad Medicine|Bon Jovi|r2
I'll Be There for You|Bon Jovi|r2
Hier kommt Alex|Die Toten Hosen|dr1
Westerland|Die Ärzte|dr1
Orinoco Flow|Enya|p1
Perfect|Fairground Attraction|p1
Hand in Hand|Koreana|p2
One|Metallica|r1
Express Yourself|N.W.A|h2
Straight Outta Compton|N.W.A|h1
A Groovy Kind of Love|Phil Collins|p1
Where Is My Mind?|Pixies|r1
Every Rose Has Its Thorn|Poison|r2
It Takes Two|Rob Base & DJ E-Z Rock|h2
The Look|Roxette|pr1
Fast Car|Tracy Chapman|p1
Desire|U2|r2
Teardrops|Womack & Womack|p1
The Only Way Is Up|Yazz|pt2
# 1989
Poison|Alice Cooper|r1
We Didn't Start the Fire|Billy Joel|p1
Ride on Time|Black Box|t1
If I Could Turn Back Time|Cher|p1
Wicked Game|Chris Isaak|r1
Looking for Freedom|David Hasselhoff|pw1
Personal Jesus|Depeche Mode|pr1
Epic|Faith No More|r1
Swing the Mood|Jive Bunny & The Mastermixers|w3
Lambada|Kaoma|ptw1
French Kiss|Lil Louis|t3
Like a Prayer|Madonna|p1
Das Omen (Teil 1)|Mysterious Art|dt3
Another Day in Paradise|Phil Collins|p1
Fight the Power|Public Enemy|h2
I Want It All|Queen|r1
The Miracle|Queen|r3
Listen to Your Heart|Roxette|p2
Pump Up the Jam|Technotronic|t1
Love Shack|The B-52's|pr1
Eternal Flame|The Bangles|p1
The Best|Tina Turner|p1
Free Fallin'|Tom Petty|r1
# 1990
Thunderstruck|AC/DC|r1
Killer|Adamski|t2
Groove Is in the Heart|Deee-Lite|pt1
Enjoy the Silence|Depeche Mode|p1
Policy of Truth|Depeche Mode|p2
World in My Eyes|Depeche Mode|p3
Tom's Diner|DNA|t2
Unbelievable|EMF|r2
Sadeness (Part I)|Enigma|pt1
More Than Words|Extreme|r1
Freedom! '90|George Michael|p2
Knockin' on Heaven's Door|Guns N' Roses|r1
Painkiller|Judas Priest|r2
I've Been Thinking About You|Londonbeat|pt1
Vogue|Madonna|pt1
Verdammt, ich lieb' dich|Matthias Reim|dw1
Pray|MC Hammer|h3
U Can't Touch This|MC Hammer|h1
It Must Have Been Love|Roxette|p1
Wind of Change|Scorpions|r1
Nothing Compares 2 U|Sinéad O'Connor|p1
The Power|SNAP!|t1
Ice Ice Baby|Vanilla Ice|h1
Cherry Pie|Warrant|r2
# 1991
Crucified|Army of Lovers|pt2
(Everything I Do) I Do It for You|Bryan Adams|pr1
Gypsy Woman (She's Homeless)|Crystal Waters|t1
Gabi und Klaus|Die Prinzen|dp2
Millionär|Die Prinzen|dp1
Summertime|DJ Jazzy Jeff & The Fresh Prince|h2
Tears in Heaven|Eric Clapton|p1
Don't Cry|Guns N' Roses|r1
November Rain|Guns N' Roses|r1
You Could Be Mine|Guns N' Roses|r2
Now That We Found Love|Heavy D & The Boyz|h2
Good Vibrations|Marky Mark & The Funky Bunch|hpt1
Unfinished Sympathy|Massive Attack|p2
Enter Sandman|Metallica|r1
Nothing Else Matters|Metallica|r1
Sad but True|Metallica|r2
The Unforgiven|Metallica|r1
Black or White|Michael Jackson|p1
Come as You Are|Nirvana|r1
In Bloom|Nirvana|r2
Lithium|Nirvana|r1
Smells Like Teen Spirit|Nirvana|r1
Alive|Pearl Jam|r1
Even Flow|Pearl Jam|r2
Jeremy|Pearl Jam|r2
Innuendo|Queen|r2
The Show Must Go On|Queen|r1
Losing My Religion|R.E.M.|r1
Shiny Happy People|R.E.M.|r1
Give It Away|Red Hot Chili Peppers|r1
Under the Bridge|Red Hot Chili Peppers|r1
Joyride|Roxette|pr1
Everybody's Free (To Feel Good)|Rozalla|t2
Rusty Cage|Soundgarden|r3
Mysterious Ways|U2|r2
One|U2|r1
# 1992
What's Up?|4 Non Blondes|r1
All That She Wants|Ace of Base|p1
Would?|Alice in Chains|r2
End of the Road|Boyz II Men|p1
Would I Lie to You?|Charles & Eddie|p1
They Want EFX|Das EFX|h3
Die da!?!|Die Fantastischen Vier|Dd1
Küssen verboten|Die Prinzen|dp1
Please Don't Go|Double You|t2
It's My Life|Dr. Alban|t1
Sing Hallelujah!|Dr. Alban|t2
Nuthin' but a 'G' Thang|Dr. Dre|h1
Jump Around|House of Pain|h1
Sweat (A La La La La Long)|Inner Circle|p1
Walk|Pantera|r1
Everybody Hurts|R.E.M.|r1
Man on the Moon|R.E.M.|r1
Creep|Radiohead|r1
Killing in the Name|Rage Against the Machine|r1
Baby Got Back|Sir Mix-a-Lot|h1
Rhythm Is a Dancer|SNAP!|t1
Runaway Train|Soul Asylum|r1
Friday I'm in Love|The Cure|r1
Das Boot|U96|dt1
I Will Always Love You|Whitney Houston|p1
# 1993
Maximum Overdrive|2 Unlimited|t3
No Limit|2 Unlimited|t1
Tribal Dance|2 Unlimited|t2
The Sign|Ace of Base|p1
Cryin'|Aerosmith|r1
Loser|Beck|r1
All for Love|Bryan Adams|p1
Mr. Vain|Culture Beat|t1
Insane in the Brain|Cypress Hill|h1
Alles nur geklaut|Die Prinzen|dp1
Alles aus Liebe|Die Toten Hosen|dr1
Wünsch dir was|Die Toten Hosen|dr2
Schrei nach Liebe|Die Ärzte|dr1
Boom! Shake the Room|DJ Jazzy Jeff & The Fresh Prince|h1
What Is Love|Haddaway|t1
Somewhere Over the Rainbow|Israel Kamakawiwo'ole|p1
Right in the Night|Jam & Spoon|t1
Are You Gonna Go My Way|Lenny Kravitz|r1
Macarena|Los del Rio|pwt1
Dreamlover|Mariah Carey|p2
Hero|Mariah Carey|p1
Without You|Mariah Carey|p1
I'd Do Anything for Love (But I Won't Do That)|Meat Loaf|r1
All Apologies|Nirvana|r2
Heart-Shaped Box|Nirvana|r1
Go West|Pet Shop Boys|p1
Gin and Juice|Snoop Dogg|h2
Who Am I (What's My Name)?|Snoop Dogg|h1
Informer|Snow|h1
Whoomp! (There It Is)|Tag Team|h2
Cannonball|The Breeders|r2
Linger|The Cranberries|r2
Passin' Me By|The Pharcyde|h3
Disarm|The Smashing Pumpkins|r3
Today|The Smashing Pumpkins|r2
C.R.E.A.M.|Wu-Tang Clan|h1
# 1994
Sabotage|Beastie Boys|hr1
Baby, I Love Your Way|Big Mountain|p2
Girls & Boys|Blur|r1
Parklife|Blur|r2
Always|Bon Jovi|r1
Streets of Philadelphia|Bruce Springsteen|r1
The Rhythm of the Night|Corona|t1
Doop|Doop|t3
Basket Case|Green Day|r1
When I Come Around|Green Day|r1
Omen III|Magic Affair|t2
All I Want for Christmas Is You|Mariah Carey|p1
Somewhere Over the Rainbow|Marusha|t2
Fade Into You|Mazzy Star|r2
Eins, Zwei, Polizei|Mo-Do|tw1
N.Y. State of Mind|Nas|h2
Closer|Nine Inch Nails|r2
Hurt|Nine Inch Nails|r2
Live Forever|Oasis|r2
Glory Box|Portishead|p2
United|Prince Ital Joe|t2
Cotton Eye Joe|Rednex|tw1
Hyper Hyper|Scooter|t1
Kiss from a Rose|Seal|p1
Black Hole Sun|Soundgarden|r1
Interstate Love Song|Stone Temple Pilots|r3
Zombie|The Cranberries|r1
Big Poppa|The Notorious B.I.G.|h2
Juicy|The Notorious B.I.G.|h1
Come Out and Play|The Offspring|r2
Self Esteem|The Offspring|r1
Regulate|Warren G|h1
Buddy Holly|Weezer|r1
Say It Ain't So|Weezer|r2
Love Is All Around|Wet Wet Wet|p1
Saturday Night|Whigfield|tw1
7 Seconds|Youssou N'Dour|p1
# 1995
California Love|2Pac|h1
Ironic|Alanis Morissette|pr1
You Oughta Know|Alanis Morissette|pr1
Herz an Herz|Blümchen|dt1
Gangsta's Paradise|Coolio|h1
Sie ist weg|Die Fantastischen Vier|Dd1
Insomnia|Faithless|t1
Nordisch by Nature|Fettes Brot|Dd1
Be My Lover|La Bouche|t1
Fantasy|Mariah Carey|p2
Earth Song|Michael Jackson|p1
You Are Not Alone|Michael Jackson|p1
Where the Wild Roses Grow|Nick Cave & The Bad Seeds|r1
Champagne Supernova|Oasis|r2
Don't Look Back in Anger|Oasis|r1
Wonderwall|Oasis|r1
Shimmy Shimmy Ya|Ol' Dirty Bastard|h2
Common People|Pulp|r1
Fake Plastic Trees|Radiohead|r2
High and Dry|Radiohead|r2
Du riechst so gut|Rammstein|dr2
Rammstein|Rammstein|dr2
My Friends|Red Hot Chili Peppers|r3
Children|Robert Miles|t1
Scatman's World|Scatman John|pt2
Boombastic|Shaggy|hp1
Back for Good|Take That|p1
1979|The Smashing Pumpkins|r1
Bullet with Butterfly Wings|The Smashing Pumpkins|r1
Ich find dich scheiße|Tic Tac Toe|dD2
Waterfalls|TLC|p1
Hold Me, Thrill Me, Kiss Me, Kill Me|U2|r2
# 1996
Hit 'Em Up|2Pac|h1
Time to Say Goodbye (Con te partirò)|Andrea Bocelli|p1
Spaceman|Babylon Zoo|r1
Quit Playing Games (With My Heart)|Backstreet Boys|p1
No Diggity|Blackstreet|h1
Boomerang|Blümchen|dt2
Because You Loved Me|Céline Dion|p2
Zehn kleine Jägermeister|Die Toten Hosen|drw1
I Love You Always Forever|Donna Lewis|p2
Jein|Fettes Brot|Dd1
Killing Me Softly With His Song|Fugees|hp1
Ready or Not|Fugees|h1
Freed from Desire|Gala|tw1
Stupid Girl|Garbage|r3
Fastlove|George Michael|p2
Jesus to a Child|George Michael|p3
Virtual Insanity|Jamiroquai|p1
Return of the Mack|Mark Morrison|p2
Until It Sleeps|Metallica|r2
Coco Jamboo|Mr. President|tp1
If I Ruled the World (Imagine That)|Nas|h2
Don't Speak|No Doubt|pr1
Bulls on Parade|Rage Against the Machine|r1
One & One|Robert Miles|t2
Say You'll Be There|Spice Girls|p2
Wannabe|Spice Girls|p1
Lovefool|The Cardigans|p1
Breathe|The Prodigy|t1
Firestarter|The Prodigy|t1
Verpiss dich|Tic Tac Toe|dD2
Un-Break My Heart|Toni Braxton|p1
Born Slippy|Underworld|t1
# 1997
Barbie Girl|Aqua|pt1
Doctor Jones|Aqua|pt2
As Long as You Love Me|Backstreet Boys|p1
Everybody (Backstreet's Back)|Backstreet Boys|p1
Samba de Janeiro|Bellini|tw1
Song 2|Blur|r1
Nur geträumt|Blümchen|dt3
Tubthumping|Chumbawamba|pr1
My Heart Will Go On|Céline Dion|p1
Around the World|Daft Punk|t1
Everlong|Foo Fighters|r1
Monkey Wrench|Foo Fighters|r2
My Hero|Foo Fighters|r1
A-N-N-A|Freundeskreis|Dd1
Together Again|Janet Jackson|p2
Bitch|Meredith Brooks|r2
The Memory Remains|Metallica|r2
Torn|Natalie Imbruglia|p1
I'll Be Missing You|Puff Daddy|h1
Karma Police|Radiohead|r1
No Surprises|Radiohead|r1
Paranoid Android|Radiohead|r1
Du hast|Rammstein|dr1
Engel|Rammstein|dr1
Angels|Robbie Williams|p1
Ecuador|Sash!|t1
Encore une fois|Sash!|t1
Truly Madly Deeply|Savage Garden|p1
Stop|Spice Girls|p2
Fly|Sugar Ray|r3
Hypnotize|The Notorious B.I.G.|h1
Mo Money Mo Problems|The Notorious B.I.G.|h1
Smack My Bitch Up|The Prodigy|t2
Bitter Sweet Symphony|The Verve|r1
Semi-Charmed Life|Third Eye Blind|r2
Warum?|Tic Tac Toe|dDp1
Free|Ultra Naté|t1
Alane|Wes|pt1
Gettin' Jiggy wit It|Will Smith|h1
Men in Black|Will Smith|h1
Weiß' der Geier|Wolfgang Petry|dw1
# 1998
Füchse|Absolute Beginner|Dd2
Hammerhart|Absolute Beginner|Dd1
Liebes Lied|Absolute Beginner|Dd1
I Don't Want to Miss a Thing|Aerosmith|r1
C'est la vie|B*Witched|p2
Intergalactic|Beastie Boys|h1
...Baby One More Time|Britney Spears|p1
Believe|Cher|pt1
Männer sind Schweine|Die Ärzte|dr1
Ruff Ryders' Anthem|DMX|h1
Blue (Da Ba Dee)|Eiffel 65|t1
Gangster Trippin'|Fatboy Slim|t3
Praise You|Fatboy Slim|t1
The Rockafeller Skank|Fatboy Slim|t1
Tabula Rasa|Freundeskreis|Dd3
Iris|Goo Goo Dolls|r1
Guildo hat euch lieb!|Guildo Horn|dw2
Flagpole Sitta|Harvey Danger|r3
Hard Knock Life (Ghetto Anthem)|JAY-Z|h1
Freak on a Leash|Korn|r1
Got the Life|Korn|r2
Doo Wop (That Thing)|Lauryn Hill|h1
Bailando|Loona|ptw1
Frozen|Madonna|p1
Ray of Light|Madonna|pt1
The Dope Show|Marilyn Manson|r2
Teardrop|Massive Attack|p1
You Get What You Give|New Radicals|pr1
Flugzeuge im Bauch|Oli P.|dDp1
Ghetto Supastar (That Is What You Are)|Pras|h1
La Copa de la Vida|Ricky Martin|p1
Viva Forever|Spice Girls|p2
Music Sounds Better with You|Stardust|t1
Pretty Fly (For a White Guy)|The Offspring|r1
Why Don't You Get a Job?|The Offspring|r1
# 1999
Reimemonster|Afrob|D1
Anton aus Tirol|Anton feat. DJ Ötzi|wd1
I Want It That Way|Backstreet Boys|p1
Red Alert|Basement Jaxx|t2
All the Small Things|blink-182|r1
What's My Age Again?|blink-182|r1
Genie in a Bottle|Christina Aguilera|p1
Sandstorm|Darude|t1
Bills, Bills, Bills|Destiny's Child|p2
Say My Name|Destiny's Child|p1
MfG|Die Fantastischen Vier|Dd1
Forgot About Dre|Dr. Dre|h1
Still D.R.E.|Dr. Dre|h1
The Next Episode|Dr. Dre|h1
Du trägst keine Liebe in dir|Echt|dp1
My Name Is|Eminem|h1
Learn to Fly|Foo Fighters|r1
Big Pimpin'|JAY-Z|h2
If You Had My Love|Jennifer Lopez|p2
Waiting for Tonight|Jennifer Lopez|pt1
Steal My Sunshine|Len|p2
Break Stuff|Limp Bizkit|r1
Nookie|Limp Bizkit|r2
Mambo No. 5|Lou Bega|pw1
Natural Blues|Moby|t2
Porcelain|Moby|t1
Why Does My Heart Feel So Bad?|Moby|t1
So bist du|Oli P.|dDp2
Guerrilla Radio|Rage Against the Machine|r1
Californication|Red Hot Chili Peppers|r1
Otherside|Red Hot Chili Peppers|r1
Scar Tissue|Red Hot Chili Peppers|r1
Livin' la Vida Loca|Ricky Martin|p1
When You Say Nothing at All|Ronan Keating|p1
Maria Maria|Santana|p1
Smooth|Santana|pr1
Kiss Me|Sixpence None the Richer|p1
Maschen-Draht-Zaun|Stefan Raab|dw1
She's So High|Tal Bachman|r3
No Scrubs|TLC|p1
Boom, Boom, Boom, Boom!!|Vengaboys|tpw1
We're Going to Ibiza!|Vengaboys|tpw1
Kernkraft 400|Zombie Nation|t1
# 2000
Bye Bye Bye|*NSYNC|p1
Kryptonite|3 Doors Down|r1
I'm Outta Love|Anastacia|p1
Around the World (La La La La La)|ATC|tp1
It's My Life|Bon Jovi|r1
Oops!... I Did It Again|Britney Spears|p1
Es ist geil, ein Arschloch zu sein|Christian|dw2
Trouble|Coldplay|r2
Yellow|Coldplay|r1
One More Time|Daft Punk|t1
Türlich, Türlich (Sicher, Dicker)|Das Bo|Dd1
Bon Voyage|Deichkind|Dd2
Independent Women, Pt. I|Destiny's Child|p1
Hey Baby|DJ Ötzi|w1
Stan|Eminem|h1
The Real Slim Shady|Eminem|h1
My Way|Limp Bizkit|r2
Rollin' (Air Raid Vehicle)|Limp Bizkit|r1
Crawling|Linkin Park|r1
In the End|Linkin Park|r1
One Step Closer|Linkin Park|r1
Papercut|Linkin Park|r2
American Pie|Madonna|p2
Music|Madonna|pt1
Lady (Hear Me Tonight)|Modjo|t1
Country Grammar (Hot Shit)|Nelly|h2
Cowboy und Indianer|Olaf Henning|wd1
Ms. Jackson|OutKast|h1
Last Resort|Papa Roach|r1
Rock DJ|Robbie Williams|pt1
It Wasn't Me|Shaggy|hp1
Thong Song|Sisqó|h1
Groovejet (If This Ain't Love)|Spiller|t1
Beautiful Day|U2|r1
Teenage Dirtbag|Wheatus|r1
Großer Bruder|Zlatko|dw3
# 2001
Because I Got High|Afroman|h1
Fallin'|Alicia Keys|p1
The Rock Show|blink-182|r2
Lady Marmalade|Christina Aguilera|p1
Digital Love|Daft Punk|t2
Harder, Better, Faster, Stronger|Daft Punk|t1
Schwule Mädchen|Fettes Brot|Dd1
Clint Eastwood|Gorillaz|hr1
Can't Get You Out of My Head|Kylie Minogue|pt1
Family Affair|Mary J. Blige|p1
Get Ur Freak On|Missy Elliott|h1
20 Zentimeter|Möhre|w3
How You Remind Me|Nickelback|r1
Daylight in Your Eyes|No Angels|p1
Get the Party Started|P!nk|p1
Feuer frei!|Rammstein|dr1
Ich will|Rammstein|dr1
Mutter|Rammstein|dr1
Sonne|Rammstein|dr1
Somethin' Stupid|Robbie Williams|p1
Dickes B|Seeed|dD1
Whenever, Wherever|Shakira|p1
Fat Lip|Sum 41|r1
In Too Deep|Sum 41|r1
Aerials|System of a Down|r1
Chop Suey!|System of a Down|r1
Toxicity|System of a Down|r1
Wherever You Will Go|The Calling|r1
Last Nite|The Strokes|r1
Fell in Love with a Girl|The White Stripes|r1
Schism|Tool|r2
Drops of Jupiter|Train|pr1
Follow Me|Uncle Kracker|p1
Hash Pipe|Weezer|r3
Island in the Sun|Weezer|r1
# 2002
Complicated|Avril Lavigne|pr1
Sk8er Boi|Avril Lavigne|rp1
Satisfaction|Benny Benassi|t1
Beautiful|Christina Aguilera|p1
Dirrty|Christina Aguilera|p1
Clocks|Coldplay|pr1
In My Place|Coldplay|r2
The Scientist|Coldplay|r1
Cleanin' Out My Closet|Eminem|h1
Lose Yourself|Eminem|h1
Sing for the Moment|Eminem|h2
Without Me|Eminem|h1
All My Life|Foo Fighters|r1
Times Like These|Foo Fighters|r1
Der Weg|Herbert Grönemeyer|d1
Mensch|Herbert Grönemeyer|d1
'03 Bonnie & Clyde|JAY-Z|h1
Jenny from the Block|Jennifer Lopez|p1
Hurt|Johnny Cash|r1
Cry Me a River|Justin Timberlake|p1
Like I Love You|Justin Timberlake|p2
Aserejé (The Ketchup Song)|Las Ketchup|ptw1
Die Another Day|Madonna|pt2
Work It|Missy Elliott|h1
Dilemma|Nelly|h1
Hot in Herre|Nelly|h1
Don't Know Why|Norah Jones|p1
No One Knows|Queens of the Stone Age|r1
By the Way|Red Hot Chili Peppers|r1
Can't Stop|Red Hot Chili Peppers|r1
The Zephyr Song|Red Hot Chili Peppers|r2
Feel|Robbie Williams|p1
Nessaja|Scooter|t1
Ein Kompliment|Sportfreunde Stiller|dr1
All the Things She Said|t.A.T.u.|pt1
Weak Become Heroes|The Streets|h3
A Thousand Miles|Vanessa Carlton|p1
# 2003
21 Questions|50 Cent|h2
In da Club|50 Cent|h1
P.I.M.P.|50 Cent|h1
Baby Boy|Beyoncé|p2
Crazy in Love|Beyoncé|p1
Feeling This|blink-182|r2
I Miss You|blink-182|r1
Me Against the Music|Britney Spears|p2
Toxic|Britney Spears|p1
Ab in den Süden|Buddy vs. DJ The Wave|dtw1
Lebt denn dr alte Holzmichl noch...?|De Randfichten|dw1
White Flag|Dido|p1
Unrockbar|Die Ärzte|dr1
Bring Me to Life|Evanescence|r1
Going Under|Evanescence|r2
My Immortal|Evanescence|r1
Stacy's Mom|Fountains of Wayne|r1
Mad World|Gary Jules|p1
The Reason|Hoobastank|r1
Viva Colonia|Höhner|wd1
99 Problems|JAY-Z|h1
Are You Gonna Be My Girl|Jet|r1
Move Your Feet|Junior Senior|t2
Milkshake|Kelis|hp1
Behind Blue Eyes|Limp Bizkit|r1
Faint|Linkin Park|r1
Numb|Linkin Park|r1
Somewhere I Belong|Linkin Park|r1
St. Anger|Metallica|r2
Hysteria|Muse|r1
Time Is Running Out|Muse|r1
Dragostea din tei|O-Zone|pt1
Hey Ya!|OutKast|hp1
Ich kenne nichts (das so schön ist wie du)|RZA|dDh2
Maria (I Like It Loud)|Scooter|t1
Shut Up|The Black Eyed Peas|p1
Where Is the Love?|The Black Eyed Peas|ph1
I Believe in a Thing Called Love|The Darkness|r1
Mr. Brightside|The Killers|r1
Seven Nation Army|The White Stripes|rw1
Denkmal|Wir sind Helden|dr1
Guten Tag (Die Reklamation)|Wir sind Helden|dr1
Müssen nur wollen|Wir sind Helden|dr1
Maps|Yeah Yeah Yeahs|r2
Für dich|Yvonne Catterfeld|dp1
# 2004
My Happy Ending|Avril Lavigne|pr1
Electric Ghetto|Bushido|D3
Goodies|Ciara|hp2
Troy|Die Fantastischen Vier|Dd1
Just Lose It|Eminem|h1
Like Toy Soldiers|Eminem|h1
Mosh|Eminem|h3
Call on Me|Eric Prydz|t1
Take Me Out|Franz Ferdinand|r1
American Idiot|Green Day|r1
Boulevard of Broken Dreams|Green Day|r1
Holiday|Green Day|r1
Jesus of Suburbia|Green Day|r2
Wake Me Up When September Ends|Green Day|r1
What You Waiting For?|Gwen Stefani|pt1
Geile Zeit|Juli|dp1
Perfekte Welle|Juli|dp1
Jesus Walks|Kanye West|h1
Somewhere Only We Know|Keane|pr1
Since U Been Gone|Kelly Clarkson|p1
Let Me Love You|Mario|p1
Float On|Modest Mouse|r2
Helena|My Chemical Romance|r2
I'm Not Okay (I Promise)|My Chemical Romance|r2
Amerika|Rammstein|dr1
Mein Teil|Rammstein|dr1
Ohne dich|Rammstein|dr1
Schnappi, das kleine Krokodil|Schnappi|dw1
Fuffies im Club|Sido|D1
Mein Block|Sido|D1
Durch die Nacht|Silbermond|dp2
Symphonie|Silbermond|dp1
Drop It Like It's Hot|Snoop Dogg|h1
All These Things That I've Done|The Killers|r2
Somebody Told Me|The Killers|r1
Lola's Theme|The Shapeshifters|t1
Vertigo|U2|r1
Yeah!|Usher|hp1
# 2005
Candy Shop|50 Cent|h1
Just a Lil Bit|50 Cent|h2
I Bet You Look Good on the Dancefloor|Arctic Monkeys|r1
Bat Country|Avenged Sevenfold|r2
Love Generation|Bob Sinclar|t1
Fix You|Coldplay|pr1
Speed of Sound|Coldplay|r2
Axel F|Crazy Frog|tw1
Bad Day|Daniel Powter|p1
Die Eine 2005|Die Firma|Dd1
Dance, Dance|Fall Out Boy|r1
Sugar, We're Goin Down|Fall Out Boy|r1
Emanuela|Fettes Brot|Dd1
Best of You|Foo Fighters|r1
Dare|Gorillaz|t1
Feel Good Inc.|Gorillaz|hr1
Hollaback Girl|Gwen Stefani|p1
Gold Digger|Kanye West|h1
Hung Up|Madonna|pt1
We Belong Together|Mariah Carey|p1
Benzin|Rammstein|dr2
Pon de Replay|Rihanna|p1
Ding|Seeed|dD1
Hips Don't Lie|Shakira|p1
B.Y.O.B.|System of a Down|r1
Hypnotize|System of a Down|r1
Lonely Day|System of a Down|r1
Don't Phunk with My Heart|The Black Eyed Peas|p1
My Humps|The Black Eyed Peas|p1
Hate It or Love It|The Game|h1
Don't Cha|The Pussycat Dolls|p1
Durch den Monsun|Tokio Hotel|dpr1
Schrei|Tokio Hotel|dpr2
Beverly Hills|Weezer|r2
Gekommen um zu bleiben|Wir sind Helden|dr2
Nur ein Wort|Wir sind Helden|dp1
Von hier an blind|Wir sind Helden|dr2
Dieser Weg|Xavier Naidoo|d1
Wo willst du hin?|Xavier Naidoo|d2
# 2006
I Wanna Love You|Akon|h2
Smack That|Akon|hp1
Back to Black|Amy Winehouse|p1
Rehab|Amy Winehouse|p1
You Know I'm No Good|Amy Winehouse|p1
Irreplaceable|Beyoncé|p1
Sonnenbank Flavour|Bushido|D2
Von der Skyline zum Bordstein zurück|Bushido|D2
Put Your Hands Up for Detroit|Fedde Le Grand|t1
Crazy|Gnarls Barkley|p1
My Love|Justin Timberlake|p2
SexyBack|Justin Timberlake|p1
What Goes Around... Comes Around|Justin Timberlake|p1
Knights of Cydonia|Muse|r1
Starlight|Muse|r1
Supermassive Black Hole|Muse|r1
Teenagers|My Chemical Romance|r1
Welcome to the Black Parade|My Chemical Romance|r1
All Good Things (Come to an End)|Nelly Furtado|p1
Maneater|Nelly Furtado|p1
Promiscuous|Nelly Furtado|p1
Say It Right|Nelly Furtado|p1
Apologize|OneRepublic|p1
Young Folks|Peter Bjorn and John|p1
Dani California|Red Hot Chili Peppers|r1
Snow (Hey Oh)|Red Hot Chili Peppers|r1
SOS|Rihanna|pt1
Unfaithful|Rihanna|p1
Straßenjunge|Sido|D1
Das Beste|Silbermond|dp1
Chasing Cars|Snow Patrol|r1
'54, '74, '90, 2006|Sportfreunde Stiller|drw1
When You Were Young|The Killers|r1
Naïve|The Kooks|r1
She Moves in Her Own Way|The Kooks|r1
Was wir alleine nicht schaffen|Xavier Naidoo|d2
# 2007
No One|Alicia Keys|p1
Fluorescent Adolescent|Arctic Monkeys|r1
Teddy Picker|Arctic Monkeys|r2
Gimme More|Britney Spears|p1
Piece of Me|Britney Spears|p2
Alles verloren|Bushido|D3
Love Is Gone|David Guetta|t1
Junge|Die Ärzte|dr1
Ein Stern (der deinen Namen trägt)|DJ Ötzi|wd1
Low|Flo Rida|ht1
The Pretender|Foo Fighters|r1
Stark|Ich + Ich|dp2
Vom selben Stern|Ich + Ich|dp1
Let Me Think About It|Ida Corr|t2
1973|James Blunt|p1
D.A.N.C.E.|Justice|t1
Can't Tell Me Nothing|Kanye West|h2
Good Life|Kanye West|h1
Stronger|Kanye West|h1
Foundations|Kate Nash|p2
Bleeding Love|Leona Lewis|p1
Bleed It Out|Linkin Park|r1
What I've Done|Linkin Park|r1
Paper Planes|M.I.A.|h1
Electric Feel|MGMT|r1
Kids|MGMT|r1
Time to Pretend|MGMT|r2
Orange trägt nur die Müllabfuhr|Mickie Krause|w3
Grace Kelly|MIKA|p1
Relax, Take It Easy|MIKA|pt1
Misery Business|Paramore|r1
Don't Stop the Music|Rihanna|pt1
Umbrella|Rihanna|p1
Crank That (Soulja Boy)|Soulja Boy Tell'em|h1
Give It to Me|Timbaland|hp1
The Way I Are|Timbaland|hp1
# 2008
Chasing Pavements|Adele|p2
Halo|Beyoncé|p1
If I Were a Boy|Beyoncé|p1
Single Ladies (Put a Ring on It)|Beyoncé|p1
Womanizer|Britney Spears|p1
Viva la Vida|Coldplay|pr1
Mercy|Duffy|p1
American Boy|Estelle|hp1
White Winter Hymnal|Fleet Foxes|r3
Infinity 2008|Guru Josh Project|t1
I'm Yours|Jason Mraz|p1
Heartless|Kanye West|h1
Love Lockdown|Kanye West|h2
Hot N Cold|Katy Perry|p1
I Kissed a Girl|Katy Perry|p1
Day 'n' Nite|Kid Cudi|h1
Sex on Fire|Kings of Leon|r1
Use Somebody|Kings of Leon|r1
Just Dance|Lady Gaga|pt1
LoveGame|Lady Gaga|p2
Paparazzi|Lady Gaga|p1
Poker Face|Lady Gaga|pt1
A Milli|Lil Wayne|h2
Lollipop|Lil Wayne|h1
The Day That Never Comes|Metallica|r2
So What|P!nk|p1
Sober|P!nk|p2
Alles neu|Peter Fox|dD1
Haus am See|Peter Fox|d1
Schwarz zu blau|Peter Fox|d1
Stadtaffe|Peter Fox|dD2
Allein Allein|Polarkreis 18|dt1
Disturbia|Rihanna|p1
Live Your Life|T.I.|h1
Whatever You Like|T.I.|h2
Love Story|Taylor Swift|p1
You Belong with Me|Taylor Swift|p1
Human|The Killers|pr1
Mein Ding|Udo Lindenberg|dr1
# 2009
Stadt|Cassandra Steen|dp1
Sexy Bitch|David Guetta|t1
When Love Takes Over|David Guetta|t1
Das geht ab! (Wir feiern die ganze Nacht)|Die Atzen|wd1
Forever|Drake|h1
Stereo Love|Edward Maya|t1
Home|Edward Sharpe & The Magnetic Zeros|r2
Dog Days Are Over|Florence + The Machine|pr1
You've Got the Love|Florence + The Machine|p1
21 Guns|Green Day|r1
Know Your Enemy|Green Day|r1
Pflaster|Ich + Ich|dp2
Replay|Iyaz|p1
Down|Jay Sean|p1
Empire State of Mind|JAY-Z|h1
Run This Town|JAY-Z|h1
TiK ToK|Ke$ha|pt1
Bad Romance|Lady Gaga|p1
New Divide|Linkin Park|r1
Dance with Somebody|Mando Diao|r1
Party in the U.S.A.|Miley Cyrus|p1
Little Lion Man|Mumford & Sons|r1
The Cave|Mumford & Sons|r1
Uprising|Muse|r1
Fireflies|Owl City|p1
1901|Phoenix|r1
Lisztomania|Phoenix|r1
I Know You Want Me (Calle Ocho)|Pitbull|ptw1
Haifisch|Rammstein|dr2
Pussy|Rammstein|dr2
Rude Boy|Rihanna|p1
Russian Roulette|Rihanna|p1
Hey Du!|Sido|D1
Irgendwas bleibt|Silbermond|dp1
Boom Boom Pow|The Black Eyed Peas|pt1
I Gotta Feeling|The Black Eyed Peas|pt1
Rock That Body|The Black Eyed Peas|pt2
Hey, Soul Sister|Train|p1
# 2010
Rolling in the Deep|Adele|p1
I sing a Liad für di|Andreas Gabalier|wd1
Airplanes|B.o.B|h1
Nothin' on You|B.o.B|h1
Grenade|Bruno Mars|p1
Just the Way You Are|Bruno Mars|p1
The Lazy Song|Bruno Mars|p1
Fuck You|CeeLo Green|p1
Yeah 3x|Chris Brown|pt2
Barbra Streisand|Duck Sauce|tw1
Love the Way You Lie|Eminem|h1
Not Afraid|Eminem|h1
Club Can't Handle Me|Flo Rida|t1
Pumped Up Kicks|Foster the People|rp1
Power|Kanye West|h1
Runaway|Kanye West|h1
California Gurls|Katy Perry|p1
Firework|Katy Perry|p1
Teenage Dream|Katy Perry|p1
Alejandro|Lady Gaga|p1
Satellite|Lena|p1
The Catalyst|Linkin Park|r2
Hello|Martin Solveig|t1
Schatzi schenk mir ein Foto|Mickie Krause|wd1
Animal|Neon Trees|r2
Only Girl (In the World)|Rihanna|pt1
What's My Name?|Rihanna|p1
Waka Waka (This Time for Africa)|Shakira|pw1
Miami 2 Ibiza|Swedish House Mafia|t2
One (Your Name)|Swedish House Mafia|t1
Dynamite|Taio Cruz|p1
Howlin' for You|The Black Keys|r1
Tighten Up|The Black Keys|r1
An deiner Seite|Unheilig|dp2
Geboren um zu leben|Unheilig|dp1
Black and Yellow|Wiz Khalifa|h1
We No Speak Americano|Yolanda Be Cool|tw1
# 2011
Rumour Has It|Adele|p2
Set Fire to the Rain|Adele|p1
Someone Like You|Adele|p1
Mr. Saxobeat|Alexandra Stan|pt1
Levels|Avicii|t1
Safe and Sound|Capital Cities|pt1
Call Me Maybe|Carly Rae Jepsen|p1
Auf und davon|Casper|D2
So perfekt|Casper|D1
Every Teardrop Is a Waterfall|Coldplay|pr1
Paradise|Coldplay|p1
Du|Cro|D2
Easy|Cro|Dd1
Titanium|David Guetta|t1
Without You|David Guetta|t1
Lego House|Ed Sheeran|p2
The A Team|Ed Sheeran|p1
Good Feeling|Flo Rida|t1
Shake It Out|Florence + The Machine|pr1
Walk|Foo Fighters|r1
Wovon sollen wir träumen|Frida Gold|dp1
We Are Young|fun.|p1
Somebody That I Used to Know|Gotye|p1
Brenna tuats guat|Hubert von Goisern|dw1
Otis|JAY-Z|h2
On the Floor|Jennifer Lopez|pt1
Ich will nicht nach Berlin|Kraftklub|dr1
Born This Way|Lady Gaga|pt1
Judas|Lady Gaga|p2
The Edge of Glory|Lady Gaga|p1
Video Games|Lana Del Rey|p1
Party Rock Anthem|LMFAO|tp1
Sexy and I Know It|LMFAO|pt1
Midnight City|M83|pr1
Can't Hold Us|Macklemore & Ryan Lewis|h1
Moves Like Jagger|Maroon 5|p1
Ai Se Eu Te Pego|Michel Teló|pw1
What Makes You Beautiful|One Direction|p1
Give Me Everything|Pitbull|pt1
We Found Love|Rihanna|pt1
Bangarang|Skrillex|t1
Lonely Boy|The Black Keys|r1
Nur noch kurz die Welt retten|Tim Bendzko|dp1
Wenn Worte meine Sprache wären|Tim Bendzko|dp1
# 2012
Skyfall|Adele|p1
Breezeblocks|alt-J|r2
I Could Be the One|Avicii|t1
Locked Out of Heaven|Bruno Mars|p1
When I Was Your Man|Bruno Mars|p1
Einmal um die Welt|Cro|Dd1
Bück dich hoch|Deichkind|Ddt1
Leider geil (Leider geil)|Deichkind|Ddt1
Altes Fieber|Die Toten Hosen|dr1
Tage wie diese|Die Toten Hosen|dr1
Some Nights|fun.|pr1
Chabos wissen wer der Babo ist|Haftbefehl|D1
Demons|Imagine Dragons|r1
It's Time|Imagine Dragons|r2
Radioactive|Imagine Dragons|r1
Beauty and a Beat|Justin Bieber|pt1
Die Young|Ke$ha|p2
Bitch, Don't Kill My Vibe|Kendrick Lamar|h1
Money Trees|Kendrick Lamar|h2
Swimming Pools (Drank)|Kendrick Lamar|h1
Sonnentanz|Klangkarussell|t1
Songs für Liam|Kraftklub|dr2
Same Love|Macklemore & Ryan Lewis|h1
Thrift Shop|Macklemore & Ryan Lewis|h1
One More Night|Maroon 5|p1
Payphone|Maroon 5|p1
Lila Wolken|Marteria|Dd1
I Will Wait|Mumford & Sons|r1
Madness|Muse|r1
Starships|Nicki Minaj|pt1
Let Her Go|Passenger|p1
Eiserner Steg|Philipp Poisel|dp2
Wie soll ein Mensch das ertragen|Philipp Poisel|dp1
Gangnam Style|PSY|pt1
Diamonds|Rihanna|p1
Bilder im Kopf|Sido|D1
Don't You Worry Child|Swedish House Mafia|t1
Elephant|Tame Impala|r3
Feels Like We Only Go Backwards|Tame Impala|r2
I Knew You Were Trouble.|Taylor Swift|p1
We Are Never Ever Getting Back Together|Taylor Swift|p1
Ho Hey|The Lumineers|rp1
Scream & Shout|will.i.am|pt1
Schau nicht mehr zurück|Xavas|dD1
Clarity|Zedd|t1
# 2013
Willst du|Alligatoah|Dd1
Do I Wanna Know?|Arctic Monkeys|r1
Why'd You Only Call Me When You're High?|Arctic Monkeys|r1
This Is What It Feels Like|Armin van Buuren|t1
Hey Brother|Avicii|tp1
Wake Me Up|Avicii|tp1
Pompeii|Bastille|pr1
Drunk in Love|Beyoncé|p1
Hinterland|Casper|D1
Im Ascheregen|Casper|D1
Unendlichkeit|Cro|D2
Whatever|Cro|Dd1
Get Lucky|Daft Punk|pt1
White Noise|Disclosure|t2
Hold On, We're Going Home|Drake|hp1
Started from the Bottom|Drake|h1
Tsunami|DVBBS|t1
Burn|Ellie Goulding|p1
Berzerk|Eminem|h1
Rap God|Eminem|h1
The Monster|Eminem|h1
Atemlos durch die Nacht|Helene Fischer|wd1
Take Me to Church|Hozier|pr1
Let It Go|Idina Menzel|p1
Mirrors|Justin Timberlake|p1
Black Skinhead|Kanye West|h1
Bound 2|Kanye West|h2
Dark Horse|Katy Perry|p1
Roar|Katy Perry|p1
Jubel|Klingande|t1
Applause|Lady Gaga|p1
Royals|Lorde|p1
Animals|Martin Garrix|t1
We Can't Stop|Miley Cyrus|p1
Wrecking Ball|Miley Cyrus|p1
Stolen Dance|Milky Chance|p1
La La La|Naughty Boy|p1
Best Song Ever|One Direction|p1
Story of My Life|One Direction|p1
Counting Stars|OneRepublic|p1
Happy|Pharrell Williams|p1
Timber|Pitbull|pw1
Blurred Lines|Robin Thicke|p1
Einer dieser Steine|Sido|dD1
Applaus, Applaus|Sportfreunde Stiller|dr1
# 2014
Auf uns|Andreas Bourani|dp1
Break Free|Ariana Grande|pt1
Problem|Ariana Grande|p1
The Nights|Avicii|t1
Blame|Calvin Harris|t1
Summer|Calvin Harris|t1
Rather Be|Clean Bandit|t1
A Sky Full of Stars|Coldplay|p1
Magic|Coldplay|p2
Traum|Cro|Dd1
Bad|David Guetta|t2
Dangerous|David Guetta|t1
Five Hours|Deorro|t2
Turn Down for What|DJ Snake|t1
Don't|Ed Sheeran|p2
Sing|Ed Sheeran|p1
Thinking Out Loud|Ed Sheeran|p1
Bailando|Enrique Iglesias|p1
Centuries|Fall Out Boy|r1
Budapest|George Ezra|p1
Fancy|Iggy Azalea|h1
No Role Modelz|J. Cole|h1
Bang Bang|Jessie J|p1
West Coast|Lana Del Rey|p2
Prayer in C|Lilly Wood & The Prick|t1
Au Revoir|Mark Forster|dp1
Bauch und Kopf|Mark Forster|dp2
Flash mich|Mark Forster|dp1
Uptown Funk|Mark Ronson|pt1
Kids (2 Finger an den Kopf)|Marteria|Dd1
OMG|Marteria|D2
All About That Bass|Meghan Trainor|p1
Waves (Robin Schulz Remix)|Mr. Probz|t1
Anaconda|Nicki Minaj|h1
Out of the Black|Royal Blood|r2
I'm Not the Only One|Sam Smith|p1
Stay with Me|Sam Smith|p1
Chandelier|Sia|p1
Bad Blood|Taylor Swift|p2
Blank Space|Taylor Swift|p1
Shake It Off|Taylor Swift|p1
Style|Taylor Swift|p1
Red Eyes|The War on Drugs|r3
# 2015
Hello|Adele|p1
Don't Wanna Fight|Alabama Shakes|r3
Faded|Alan Walker|t1
Hulapalu|Andreas Gabalier|wd1
How Deep Is Your Love|Calvin Harris|t1
Marvin Gaye|Charlie Puth|p1
Adventure of a Lifetime|Coldplay|p1
Hymn for the Weekend|Coldplay|p1
Bye Bye|Cro|D1
Hotline Bling|Drake|h1
Jumpman|Drake|h2
Ain't Nobody (Loves Me Better)|Felix Jaehn|t1
Geiles Leben|Glasperlenspiel|dp1
Fast Car|Jonas Blue|t1
Love Yourself|Justin Bieber|p1
Sorry|Justin Bieber|p1
What Do You Mean?|Justin Bieber|p1
Hurra die Welt geht unter|K.I.Z|D1
Alright|Kendrick Lamar|h1
King Kunta|Kendrick Lamar|h1
Stole the Show|Kygo|t1
Reality|Lost Frequencies|t1
7 Years|Lukas Graham|p1
Lean On|Major Lazer|t1
Lieblingsmensch|Namika|dp1
S.O.B.|Nathaniel Rateliff & The Night Sweats|r1
Wolke 4|Philipp Dittberner|dp1
Fight Song|Rachel Platten|p1
FourFiveSeconds|Rihanna|p1
Headlights|Robin Schulz|t2
Sugar|Robin Schulz|t1
Ham kummst|Seiler und Speer|dw1
Stitches|Shawn Mendes|p1
Astronaut|Sido|Dd1
Where Are Ü Now|Skrillex|t1
Let It Happen|Tame Impala|r1
The Less I Know the Better|Tame Impala|r1
Can't Feel My Face|The Weeknd|p1
Earned It|The Weeknd|p2
The Hills|The Weeknd|p1
Antidote|Travis Scott|h2
Ride|twenty one pilots|r1
Stressed Out|twenty one pilots|r1
Auseinandergehen ist schwer|Wanda|dr3
Bologna|Wanda|dr1
Bussi Baby|Wanda|dr1
See You Again|Wiz Khalifa|hp1
# 2016
Holz|257ers|Dw1
Alone|Alan Walker|t2
Into You|Ariana Grande|p1
Side to Side|Ariana Grande|p1
Ahnma|Beginner|D1
Es war einmal|Beginner|D2
Formation|Beyoncé|p2
Bungalow|Bilderbuch|dr1
Ohne mein Team|Bonez MC|D1
Palmen aus Plastik|Bonez MC|D1
24K Magic|Bruno Mars|p1
That's What I Like|Bruno Mars|p1
Rockabye|Clean Bandit|pt1
Let Me Love You|DJ Snake|t1
One Dance|Drake|hp1
Broccoli|DRAM|h3
Can't Stop the Feeling!|Justin Timberlake|p1
Famous|Kanye West|h2
Father Stretch My Hands Pt. 1|Kanye West|h1
This Girl|Kungs|t1
Million Reasons|Lady Gaga|p2
Johnny Däpp|Lorenz Büffel|wd1
Chöre|Mark Forster|dp1
Wir sind groß|Mark Forster|dp1
In the Name of Love|Martin Garrix|t1
80 Millionen|Max Giesinger|dp1
Hardwired|Metallica|r2
Bad and Boujee|Migos|h1
Ich hab Polizei|POL1Z1STENS0HN|D1
Black Beatles|Rae Sremmurd|h1
Human|Rag'n'Bone Man|p1
Work|Rihanna|p1
Treat You Better|Shawn Mendes|p1
Nüchtern|SSIO|D2
Somebody Else|The 1975|r2
The Sound|The 1975|r1
Closer|The Chainsmokers|tp1
Don't Let Me Down|The Chainsmokers|t1
I Feel It Coming|The Weeknd|p1
Starboy|The Weeknd|p1
goosebumps|Travis Scott|h1
Heathens|twenty one pilots|r1
# 2017
No Roots|Alice Merton|p1
More Than You Know|Axwell /\ Ingrosso|t1
Was du Liebe nennst|Bausa|D1
Feels|Calvin Harris|t1
Slide|Calvin Harris|t1
Havana|Camila Cabello|p1
Bodak Yellow|Cardi B|h1
Attention|Charlie Puth|p1
Symphony|Clean Bandit|pt1
I'm the One|DJ Khaled|h1
IDGAF|Dua Lipa|p1
New Rules|Dua Lipa|p1
Castle on the Hill|Ed Sheeran|p1
Galway Girl|Ed Sheeran|pw1
Perfect|Ed Sheeran|p1
Shape of You|Ed Sheeran|p1
River|Eminem|h1
Unforgettable|French Montana|h1
Mask Off|Future|h1
Sign of the Times|Harry Styles|p1
Believer|Imagine Dragons|r1
Thunder|Imagine Dragons|pr1
Whatever It Takes|Imagine Dragons|r1
Mi Gente|J Balvin|pt1
Ohne dich|KAYEF|D3
DNA.|Kendrick Lamar|h1
HUMBLE.|Kendrick Lamar|h1
LOVE.|Kendrick Lamar|h1
Praying|Kesha|p2
It Ain't Me|Kygo|t1
Gucci Gang|Lil Pump|h1
XO TOUR Llif3|Lil Uzi Vert|h1
Green Light|Lorde|p2
Despacito|Luis Fonsi|pt1
Sowieso|Mark Forster|dp1
Silence|Marshmello|t1
Solo Dance|Martin Jensen|t1
Beggin'|Måneskin|r1
Magisch|Olexesh|D1
What About Us|P!nk|p1
Feel It Still|Portugal. The Man|pr1
Rockstar|Post Malone|h1
Too Good at Goodbyes|Sam Smith|p1
Wolves|Selena Gomez|pt1
...Ready for It?|Taylor Swift|p2
Look What You Made Me Do|Taylor Swift|p1
Something Just Like This|The Chainsmokers|pt1
The Man|The Killers|r2
# 2018
Youngblood|5 Seconds of Summer|pr1
Mama Laudaaa|Almklausi|wd1
Four Out of Five|Arctic Monkeys|r2
no tears left to cry|Ariana Grande|p1
thank u, next|Ariana Grande|p1
Eastside|benny blanco|p1
lovely|Billie Eilish|p1
when the party's over|Billie Eilish|p1
500 PS|Bonez MC|D1
One Kiss|Calvin Harris|t1
Promises|Calvin Harris|t1
5 Songs in einer Nacht|Capital Bra|D2
Berlin lebt|Capital Bra|D1
Melodien|Capital Bra|D1
Neymar|Capital Bra|D1
One Night Stand|Capital Bra|D1
I Like It|Cardi B|h1
This Is America|Childish Gambino|h1
Be Alright|Dean Lewis|p1
Taki Taki|DJ Snake|t1
God's Plan|Drake|h1
In My Feelings|Drake|h1
Nice for What|Drake|h1
Nonstop|Drake|h2
In My Mind|Dynoro|t1
Paradise|George Ezra|p2
Shotgun|George Ezra|p1
Was hast du gedacht|GZUZ|D1
Bad Liar|Imagine Dragons|r1
Natural|Imagine Dragons|r1
Cordula Grün|Josh.|dw1
All Girls Are the Same|Juice WRLD|h2
Lucid Dreams|Juice WRLD|h1
All the Stars|Kendrick Lamar|h1
Shallow|Lady Gaga|p1
Leiser|LEA|dp1
Someone You Loved|Lewis Capaldi|p1
Old Town Road|Lil Nas X|h1
Friends|Marshmello|p1
Happier|Marshmello|p1
Je ne parle pas français|Namika|dp1
High Hopes|Panic! At The Disco|pr1
Say Amen (Saturday Night)|Panic! At The Disco|r2
Better Now|Post Malone|h1
Sunflower|Post Malone|hp1
SICKO MODE|Travis Scott|h1
Moonlight|XXXTENTACION|h1
SAD!|XXXTENTACION|h1
# 2019
200 km/h|Apache 207|D1
Kein Problem|Apache 207|D1
Roller|Apache 207|D1
Wieso tust du dir das an?|Apache 207|D1
7 rings|Ariana Grande|p1
break up with your girlfriend, i'm bored|Ariana Grande|p2
SOS|Avicii|t1
Bad Guy|Billie Eilish|p1
bury a friend|Billie Eilish|p1
everything i wanted|Billie Eilish|p1
Giant|Calvin Harris|t1
Cherry Lady|Capital Bra|D1
Prinzessa|Capital Bra|D1
Tilidin|Capital Bra|D1
Money in the Grave|Drake|h2
Don't Start Now|Dua Lipa|pt1
Beautiful People|Ed Sheeran|p2
I Don't Care|Ed Sheeran|p1
Adore You|Harry Styles|p1
Lights Up|Harry Styles|p2
Watermelon Sugar|Harry Styles|p1
Sucker|Jonas Brothers|p1
Hardcore High|Juju|D2
Vermissen|Juju|Dd1
9010|KUMMER|D1
110|LEA|dD1
Immer wenn wir uns sehn|LEA|dp1
Panini|Lil Nas X|h1
Juice|Lizzo|p2
Kein Plan|Loredana|D1
Memories|Maroon 5|p1
Lose Control|MEDUZA|t1
Piece of Your Heart|MEDUZA|t1
Going Bad|Meek Mill|h2
Baller los|MERO|D1
Hobby Hobby|MERO|D1
Wolke 10|MERO|D1
Kein Schlaf|Nimo|D1
Circles|Post Malone|p1
Goodbyes|Post Malone|h2
Ausländer|Rammstein|dr1
Deutschland|Rammstein|dr1
Radio|Rammstein|dr1
Ride It|Regard|t1
Turn Me On|Riton|t2
The Box|Roddy Ricch|h1
Roses (Imanbek Remix)|SAINt JHN|t1
Post Malone|Sam Feldt|t1
How Do You Sleep?|Sam Smith|p2
Wieder Lila|Samra|D1
Lass sie gehn|Seeed|dD2
Ticket|Seeed|dD1
Señorita|Shawn Mendes|p1
Lover|Taylor Swift|p1
ME!|Taylor Swift|p2
Lo/Hi|The Black Keys|r2
Blinding Lights|The Weeknd|p1
Heartless|The Weeknd|p2
Dance Monkey|Tones and I|p1
Highest in the Room|Travis Scott|h1
EARFQUAKE|Tyler, The Creator|h1
# 2020
Mood|24kGoldn|hp1
Tu m'appelles|Adel Tawil|dp2
Bang!|AJR|p1
Bläulich|Apache 207|D1
Fame|Apache 207|D1
Unterwegs|Apache 207|D2
positions|Ariana Grande|p1
my future|Billie Eilish|p2
Therefore I Am|Billie Eilish|p1
Dynamite|BTS|p1
Frühstück in Paris|Capital Bra|D1
Nicht verdient|Capital Bra|D2
WAP|Cardi B|h1
Heather|Conan Gray|p2
Rockstar|DaBaby|h1
Du bist mein|Dardan|D3
Mies|Dardan|D1
Laugh Now Cry Later|Drake|h1
Toosie Slide|Drake|h2
Break My Heart|Dua Lipa|p1
Levitating|Dua Lipa|pt1
Physical|Dua Lipa|pt1
Godzilla|Eminem|h1
Heat Waves|Glass Animals|pr1
What's Poppin|Jack Harlow|h1
Savage Love (Laxed - Siren Beat)|Jawsh 685|p1
Head & Heart|Joel Corry|t1
Holy|Justin Bieber|p2
Lonely|Justin Bieber|p2
Rain on Me|Lady Gaga|pt1
Stupid Love|Lady Gaga|pt2
Angst|Loredana|D2
Paradise|MEDUZA|t1
Savage|Megan Thee Stallion|h1
Midnight Sky|Miley Cyrus|p1
Prisoner|Miley Cyrus|p2
Auf & ab|Montez|D1
Airwaves|Pashanim|D1
death bed (coffee for your head)|Powfu|p1
Hypnotized|Purple Disco Machine|t1
90-60-111|Shirin David|D1
Hoops|Shirin David|D2
Lasting Lover|Sigala|t2
ily (i love you baby)|Surf Mesa|t1
Is It True|Tame Impala|r3
Lost in Yesterday|Tame Impala|r2
cardigan|Taylor Swift|p1
willow|Taylor Swift|p2
In Your Eyes|The Weeknd|p1
Save Your Tears|The Weeknd|p1
The Business|Tiësto|t1
Emotions|Ufo361|D2
# 2021
Do It to It|ACRAZE|t1
Easy on Me|Adele|p1
Oh My God|Adele|p1
2 Minuten|Apache 207|D1
FAMILY TIES|Baby Keem|h1
Remember|Becky Hill|t1
Happier Than Ever|Billie Eilish|p1
Leave the Door Open|Bruno Mars|p1
Butter|BTS|p1
Kiss Me More|Doja Cat|p1
Need to Know|Doja Cat|p2
Woman|Doja Cat|p1
Way 2 Sexy|Drake|h2
Bad Habits|Ed Sheeran|p1
Shivers|Ed Sheeran|p1
Cold Heart (PNAU Remix)|Elton John|pt1
Waiting on a War|Foo Fighters|r2
abcdefu|GAYLE|p1
Enemy|Imagine Dragons|r1
Follow You|Imagine Dragons|r2
Bed|Joel Corry|t1
Peaches|Justin Bieber|p1
Hurricane|Kanye West|h1
Praise God|Kanye West|h2
Bist du okay|KUMMER|D1
Der letzte Song (Alles wird gut)|KUMMER|Dd1
INDUSTRY BABY|Lil Nas X|h1
MONTERO (Call Me by Your Name)|Lil Nas X|hp1
Where Are You Now|Lost Frequencies|t1
Drei Uhr Nachts|Mark Forster|dp1
I Wanna Be Your Slave|Måneskin|r1
ZITTI E BUONI|Måneskin|r1
deja vu|Olivia Rodrigo|p1
drivers license|Olivia Rodrigo|p1
good 4 u|Olivia Rodrigo|pr1
traitor|Olivia Rodrigo|p1
Friday|Riton|t1
Ich darf das|Shirin David|D1
Lieben wir|Shirin David|Dp1
You for Me|Sigala|t3
Sehnsucht|t-low|D1
We Made It|t-low|D1
STAY|The Kid LAROI|p1
Take My Breath|The Weeknd|p2
# 2022
Sie weiß|Ayliva|D1
Break My Soul|Beyoncé|pt1
CUFF IT|Beyoncé|p1
Quevedo: Bzrp Music Sessions, Vol. 52|Bizarrap|pt1
Crazy What Love Can Do|David Guetta|t1
I'm Good (Blue)|David Guetta|t1
Olivia|Die Zipfelbuben|wd1
Layla|DJ Robin|wd1
Jimmy Cooks|Drake|h1
Rich Flex|Drake|h1
Celestial|Ed Sheeran|p2
As It Was|Harry Styles|p1
Late Night Talking|Harry Styles|p1
Music for a Sushi Restaurant|Harry Styles|p2
Bones|Imagine Dragons|r1
Belly Dancer|Imanbek|t1
First Class|Jack Harlow|h1
Ferrari|James Hype|t1
Dicht im Flieger|Julian Sommer|wd1
Die Hard|Kendrick Lamar|h1
N95|Kendrick Lamar|h1
Afraid to Feel|LF SYSTEM|t1
Just Wanna Rock|Lil Uzi Vert|h1
About Damn Time|Lizzo|p1
Bamba|Luciano|D1
Beautiful Girl|Luciano|D1
Never Know|Luciano|D1
Made You Look|Meghan Trainor|p1
Lux Æterna|Metallica|r2
Creepin'|Metro Boomin|h1
Superhero (Heroes & Villains)|Metro Boomin|h1
Super Freaky Girl|Nicki Minaj|h1
Glatteis|Nina Chuba|dDp2
Wildberry Lillet|Nina Chuba|dDp1
Zukunft Pink|Peter Fox|dD1
Dicke Titten|Rammstein|drw1
Zeit|Rammstein|dr1
Zick Zack|Rammstein|dr2
Escapism.|RAYE|p1
Black Summer|Red Hot Chili Peppers|r2
Calm Down|Rema|p1
Lift Me Up|Rihanna|p1
SNAP|Rosa Linn|p1
Unholy|Sam Smith|pt1
Kill Bill|SZA|p1
Anti-Hero|Taylor Swift|p1
Bejeweled|Taylor Swift|p2
Karma|Taylor Swift|p1
Lavender Haze|Taylor Swift|p1
# 2023
Breaking Your Heart|Apache 207|D2
Hässlich|Ayliva|D1
What Was I Made For?|Billie Eilish|p1
Desire|Calvin Harris|t2
Miracle|Calvin Harris|t1
Prada|cassö|t1
Baby Don't Hurt Me|David Guetta|t1
Daylight|David Kushner|p1
Agora Hills|Doja Cat|h1
Paint the Town Red|Doja Cat|hp1
First Person Shooter|Drake|h1
Dance the Night|Dua Lipa|pt1
Houdini|Dua Lipa|pt1
Rescued|Foo Fighters|r2
Lovin on Me|Jack Harlow|h1
Where You Are|John Summit|t1
Strangers|Kenya Grace|t1
Padam Padam|Kylie Minogue|pt1
72 Seasons|Metallica|r2
Flowers|Miley Cyrus|p1
Barbie World|Nicki Minaj|h1
Fata Morgana|Nina Chuba|dDp2
Ich glaub ich will heut nicht mehr gehen|Nina Chuba|dDp1
Mangos mit Chili|Nina Chuba|dDp1
bad idea right?|Olivia Rodrigo|pr1
get him back!|Olivia Rodrigo|pr1
vampire|Olivia Rodrigo|p1
Lil Boo Thang|Paul Russell|p1
(It Goes Like) Nanana|Peggy Gou|t1
Deutschland|Ski Aggu|D2
Friesenjung|Ski Aggu|Dw1
Greedy|Tate McRae|p1
Is It Over Now? (Taylor's Version) (From the Vault)|Taylor Swift|p2
Now and Then|The Beatles|p1
Angry|The Rolling Stones|r1
FE!N|Travis Scott|h1
TELEKINESIS|Travis Scott|h2
Rush|Troye Sivan|pt1
Komet|Udo Lindenberg|dDp1
# 2024
Move|Adam Port|t1
we can't be friends (wait for your love)|Ariana Grande|p1
yes, and?|Ariana Grande|p2
Wunder|AYLIVA|D1
Beautiful Things|Benson Boone|pr1
Slow It Down|Benson Boone|p1
II MOST WANTED|Beyoncé|p2
Texas Hold 'Em|Beyoncé|p1
Birds of a Feather|Billie Eilish|p1
LUNCH|Billie Eilish|p1
WILDFLOWER|Billie Eilish|p2
Kisses|BL3SS|t2
Good Luck, Babe!|Chappell Roan|p1
360|Charli xcx|p1
Guess|Charli xcx|t1
Von Dutch|Charli xcx|t2
Stumblin' In|CYRIL|t1
Illusion|Dua Lipa|pt1
Training Season|Dua Lipa|p1
Houdini|Eminem|h1
Tobey|Eminem|h2
Like That|Future|h1
Too Sweet|Hozier|pr1
euphoria|Kendrick Lamar|h2
luther|Kendrick Lamar|h1
Not Like Us|Kendrick Lamar|h1
squabble up|Kendrick Lamar|h1
Die with a Smile|Lady Gaga|p1
Heavy Is the Crown|Linkin Park|r2
The Emptiness Machine|Linkin Park|r1
Messy|Lola Young|p1
Belong Together|Mark Ambor|p1
Stargazing|Myles Smith|p1
Wackelkontakt|Oimara|dw1
I Had Some Help|Post Malone|p1
APT.|ROSÉ|p1
Espresso|Sabrina Carpenter|p1
Please Please Please|Sabrina Carpenter|p1
Taste|Sabrina Carpenter|p1
A Bar Song (Tipsy)|Shaboozey|hp1
Bauch Beine Po|Shirin David|Dp1
Somedays|Sonny Fodera|t2
Fortnight|Taylor Swift|p1
The Door|Teddy Swims|p1
Million Dollar Baby|Tommy Richman|h1
Carnival|¥$|h1
# 2025
Ordinary|Alex Warren|p1
BAILE INoLVIDABLE|Bad Bunny|p2
DtMF|Bad Bunny|p1
The Subway|Chappell Roan|p1
Anxiety|Doechii|h1
NOKIA|Drake|h1
Azizam|Ed Sheeran|p1
Sapphire|Ed Sheeran|p1
Golden|HUNTR/X|p1
DAISIES|Justin Bieber|p1
Abracadabra|Lady Gaga|pt1
Up from the Bottom|Linkin Park|r1
Man I Need|Olivia Dean|p1
Love Me Not|Ravyn Lenae|p1
Manchild|Sabrina Carpenter|p1
back to friends|sombr|p1
undressed|sombr|p2
Revolving door|Tate McRae|p1
Sports car|Tate McRae|p1
Opalite|Taylor Swift|p1
The Fate of Ophelia|Taylor Swift|p1
Tau mich auf|Zartmann|dp1
`;
const GENRE = { p: 'pop', r: 'rock', h: 'hiphop', D: 'deutschrap', d: 'deutsch', t: 'dance', w: 'party' };

const LIEDER = [];
let jahr = 0;
for (const z of TEXT.trim().split('\n')) {
  if (z.startsWith('# ')) { jahr = Number(z.slice(2)); continue; }
  const [titel, interpret, art] = z.split('|').map((x) => x.trim());
  LIEDER.push({ id: `${titel}|${interpret}`, titel, interpret, jahr, genres: [...art.slice(0, -1)].map((g) => GENRE[g]), stufe: Number(art.slice(-1)) });
}

module.exports = { LIEDER };
