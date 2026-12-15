// Song list for the player. One entry per song; audio files live in songs/, cover art in art/.
// title, artist, album and art are optional. If title is missing, the file name is used.
// MP3 is the safest format for Apple Watch and iPhone.
window.SONGS = [
  { title: "Firstborn", artist: "redemptiverhymes", file: "songs/firstborn.mp3", art: "art/firstborn.jpg" },
];

// Playlists built into the page, so they show on every device.
// Playlists you make on the player itself are saved on that device only.
// Example: { name: "Gym", songs: ["songs/firstborn.mp3"] }
window.PLAYLISTS = [
];
