// Song list for the player. One entry per song; audio files live in songs/.
// title, artist and lite are optional. If title is missing, the file name is used.
// lite is a small mono copy that the Apple Watch backup player uses.
window.SONGS = [
  { title: "Firstborn", artist: "redemptiverhymes", file: "songs/firstborn.mp3", lite: "songs/lite/firstborn.mp3" },
];

// Playlists built into the page, so they show on every device.
// Playlists you make on the player itself are saved on that device only.
// Example: { name: "Gym", songs: ["songs/firstborn.mp3"] }
window.PLAYLISTS = [
];
