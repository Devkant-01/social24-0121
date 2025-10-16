import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { initializeApp } from 'firebase/app';
import { getAnalytics } from "firebase/analytics";
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged, signOut } from 'firebase/auth';
import { getFirestore, doc, getDoc, addDoc, setDoc, updateDoc, deleteDoc, onSnapshot, collection, query, where, serverTimestamp, runTransaction, getDocs } from 'firebase/firestore';
import { MessageSquare, Home as HomeIcon, Compass, User, Search, LogOut, Send, PlusCircle } from 'lucide-react';

// Define the user's placeholder config as a fallback for missing environment variables
const FALLBACK_FIREBASE_CONFIG = {
  apiKey: "AIzaSyAW7I1lVE_nfhfnscnNBTuFf7h4sLfLvG8",
  authDomain: "unispere.firebaseapp.com",
  projectId: "unispere",
  storageBucket: "unispere.firebasestorage.app",
  messagingSenderId: "142810156713",
  appId: "1:142810156713:web:1abcc5d7a599a28af323b8",
  measurementId: "G-F1RVPPFQ2R"
};

// Initialize Firebase
const app = initializeApp(FALLBACK_FIREBASE_CONFIG);
const analytics = getAnalytics(app);

// Use the environment config if available and non-empty. Otherwise, use the fallback.
const providedConfig = (typeof __firebase_config !== 'undefined' && __firebase_config) ? JSON.parse(__firebase_config) : {};
const HAS_VALID_ENV_CONFIG = Object.keys(providedConfig).length > 0;
const firebaseConfig = HAS_VALID_ENV_CONFIG ? providedConfig : FALLBACK_FIREBASE_CONFIG;

// Use environment ID, falling back to the config's projectId if environment fails
const appId = typeof __app_id !== 'undefined' ? __app_id : firebaseConfig.projectId; 
const initialAuthToken = typeof __initial_auth_token !== 'undefined' ? __initial_auth_token : null;

// Helper to convert Firestore Timestamp to readable time
const formatTime = (timestamp) => {
  if (timestamp?.toDate) {
    return timestamp.toDate().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  }
  return 'Just now';
};

// Helper to define Firestore paths
const getPaths = (uid) => ({
  userCollection: `artifacts/${appId}/public/data/unisphere_users`,
  postsCollection: `artifacts/${appId}/public/data/unisphere_posts`,
  messagesCollection: `artifacts/${appId}/public/data/unisphere_messages`,
  currentUserDoc: `artifacts/${appId}/public/data/unisphere_users/${uid}`,
});

// Utility to ensure arrays are sorted by timestamp
const sortByTimestampDesc = (a, b) => (b.timestamp?.toMillis() || 0) - (a.timestamp?.toMillis() || 0);
const sortByTimestampAsc = (a, b) => (a.timestamp?.toMillis() || 0) - (b.timestamp?.toMillis() || 0);

// Utility function for delay (used in exponential backoff)
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// --- Individual Components ---

// A simple card for displaying a post
const PostCard = ({ post, currentUserId, onLike }) => {
  const isLiked = post.likes?.includes(currentUserId);
  const likeCount = post.likes?.length || 0;

  return (
    <div className="bg-white p-4 border border-gray-100 rounded-xl shadow-lg mb-4 transition duration-300 ease-in-out hover:shadow-xl">
      <div className="flex items-center mb-3">
        <div className="w-10 h-10 bg-indigo-200 text-indigo-700 font-bold rounded-full flex items-center justify-center text-sm mr-3">
          {post.username ? post.username[0].toUpperCase() : 'U'}
        </div>
        <div>
          <p className="font-semibold text-gray-800">{post.username || 'Anonymous'}</p>
          <p className="text-xs text-gray-500">{formatTime(post.timestamp)}</p>
        </div>
      </div>
      <p className="text-gray-700 mb-4 whitespace-pre-wrap">{post.content}</p>
      <div className="flex items-center space-x-4 border-t pt-3">
        <button
          onClick={() => onLike(post.id, isLiked)}
          className={`flex items-center text-sm font-medium transition duration-150 ${isLiked ? 'text-red-500' : 'text-gray-500 hover:text-red-400'}`}
        >
          <svg
            className={`w-5 h-5 mr-1 ${isLiked ? 'fill-current' : 'hover:fill-current'}`}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
          </svg>
          {likeCount} {likeCount === 1 ? 'Like' : 'Likes'}
        </button>
      </div>
    </div>
  );
};

// Input form for creating a new post
const CreatePostForm = ({ currentUserId, username, db, onPostCreated }) => {
  const [content, setContent] = useState('');
  const [isPosting, setIsPosting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!content.trim() || isPosting || !currentUserId || !username) return;

    setIsPosting(true);
    const paths = getPaths(currentUserId);
    const newPost = {
      userId: currentUserId,
      username: username,
      content: content.trim(),
      timestamp: serverTimestamp(),
      likes: [],
    };

    try {
      await addDoc(collection(db, paths.postsCollection), newPost);
      setContent('');
      onPostCreated('Post created successfully!');
    } catch (error) {
      console.error('Error creating post:', error);
      onPostCreated('Failed to create post.', true);
    } finally {
      setIsPosting(false);
    }
  };

  return (
    <div className="bg-white p-5 rounded-xl shadow-2xl mb-6 border border-indigo-100">
      <h3 className="text-xl font-bold text-indigo-700 mb-3 flex items-center">
        <PlusCircle className="w-5 h-5 mr-2" /> Create New Post
      </h3>
      <form onSubmit={handleSubmit}>
        <textarea
          className="w-full p-3 border border-indigo-200 rounded-lg focus:ring-indigo-500 focus:border-indigo-500 resize-y min-h-[80px]"
          placeholder={`What's on your mind, ${username}?`}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          disabled={isPosting}
        />
        <div className="flex justify-end mt-3">
          <button
            type="submit"
            className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-2 px-4 rounded-full transition duration-300 disabled:opacity-50 flex items-center"
            disabled={!content.trim() || isPosting}
          >
            {isPosting ? (
              <svg className="animate-spin h-5 w-5 mr-3 text-white" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
            ) : (
              <Send className="w-4 h-4 mr-2 transform -rotate-45" />
            )}
            Post
          </button>
        </div>
      </form>
    </div>
  );
};

// Message Board View (Simplified Global Chat)
const ChatView = ({ currentUserId, username, db, messages }) => {
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const chatEndRef = React.useRef(null);

  const paths = getPaths(currentUserId);

  const sendMessage = async (e) => {
    e.preventDefault();
    if (!input.trim() || isSending) return;

    setIsSending(true);
    const newMessage = {
      senderId: currentUserId,
      senderName: username,
      text: input.trim(),
      timestamp: serverTimestamp(),
    };

    try {
      await addDoc(collection(db, paths.messagesCollection), newMessage);
      setInput('');
    } catch (error) {
      console.error('Error sending message:', error);
    } finally {
      setIsSending(false);
    }
  };

  // Scroll to bottom when messages update
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  return (
    <div className="h-full flex flex-col bg-gray-50 rounded-xl shadow-inner border border-indigo-100">
      <header className="p-4 bg-indigo-600 text-white font-bold text-lg rounded-t-xl">
        Global Unisphere Chat
      </header>
      <div className="flex-grow p-4 overflow-y-auto space-y-4 custom-scrollbar">
        {messages.sort(sortByTimestampAsc).map((msg) => {
          const isOwn = msg.senderId === currentUserId;
          return (
            <div key={msg.id} className={`flex ${isOwn ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-xs lg:max-w-md p-3 rounded-2xl shadow-md ${
                  isOwn
                    ? 'bg-indigo-500 text-white rounded-br-none'
                    : 'bg-white text-gray-800 border border-gray-200 rounded-tl-none'
                }`}
              >
                {!isOwn && <p className="font-semibold text-xs mb-1 opacity-80">{msg.senderName}</p>}
                <p className="whitespace-pre-wrap">{msg.text}</p>
                <span className={`block text-xs mt-1 ${isOwn ? 'text-indigo-200' : 'text-gray-500'} text-right`}>
                  {formatTime(msg.timestamp)}
                </span>
              </div>
            </div>
          );
        })}
        <div ref={chatEndRef} />
      </div>
      <form onSubmit={sendMessage} className="p-4 border-t bg-white rounded-b-xl">
        <div className="flex space-x-2">
          <input
            type="text"
            className="flex-grow p-3 border border-gray-300 rounded-full focus:ring-indigo-500 focus:border-indigo-500"
            placeholder="Type a message..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={isSending}
          />
          <button
            type="submit"
            className="bg-indigo-600 hover:bg-indigo-700 text-white p-3 rounded-full transition duration-300 disabled:opacity-50"
            disabled={!input.trim() || isSending}
          >
            <Send className="w-5 h-5 transform -rotate-45" />
          </button>
        </div>
      </form>
    </div>
  );
};

// Displaying a list of posts
const PostFeed = ({ posts, currentUserId, db, title }) => {
  const handleLike = useCallback(async (postId, isCurrentlyLiked) => {
    if (!currentUserId || !db) return;

    const paths = getPaths(currentUserId);
    const postRef = doc(db, paths.postsCollection, postId);

    try {
      await runTransaction(db, async (transaction) => {
        const postDoc = await transaction.get(postRef);
        if (!postDoc.exists()) {
          throw 'Post does not exist!';
        }

        const currentLikes = postDoc.data().likes || [];
        let newLikes;

        if (isCurrentlyLiked) {
          // Unlike
          newLikes = currentLikes.filter((uid) => uid !== currentUserId);
        } else {
          // Like
          newLikes = [...currentLikes, currentUserId];
        }

        transaction.update(postRef, { likes: newLikes });
      });
    } catch (e) {
      console.error('Like transaction failed: ', e);
    }
  }, [currentUserId, db]);

  return (
    <div className="w-full">
      {title && <h2 className="text-2xl font-extrabold text-indigo-800 mb-4">{title}</h2>}
      {posts.length === 0 ? (
        <div className="p-6 text-center bg-white rounded-xl shadow-inner text-gray-500">
          No posts found. Be the first to post!
        </div>
      ) : (
        posts.sort(sortByTimestampDesc).map((post) => (
          <PostCard key={post.id} post={post} currentUserId={currentUserId} onLike={handleLike} />
        ))
      )}
    </div>
  );
};

// Profile view (either current user or a searched user)
const ProfileView = ({ userProfile, currentUserId, posts, isOwnProfile, db }) => {
  const userPosts = useMemo(() => {
    return posts.filter(p => p.userId === userProfile.uid);
  }, [posts, userProfile.uid]);

  // Handler to update the bio (only visible for own profile)
  const [newBio, setNewBio] = useState(userProfile.bio || '');
  const [isEditing, setIsEditing] = useState(false);

  useEffect(() => {
    setNewBio(userProfile.bio || '');
  }, [userProfile.bio]);

  const handleSaveBio = async () => {
    if (!db || !currentUserId || !newBio.trim()) return;
    const paths = getPaths(currentUserId);
    const userRef = doc(db, paths.userCollection, currentUserId);

    try {
      await updateDoc(userRef, { bio: newBio.trim() });
      setIsEditing(false);
    } catch (error) {
      console.error('Error updating bio:', error);
    }
  };

  return (
    <div className="max-w-3xl mx-auto">
      <div className="bg-white p-6 rounded-xl shadow-2xl mb-8 border border-indigo-100">
        <div className="flex items-center space-x-6">
          <div className="w-24 h-24 bg-indigo-500 text-white font-extrabold text-4xl rounded-full flex items-center justify-center shadow-lg border-4 border-white">
            {userProfile.username ? userProfile.username[0].toUpperCase() : 'U'}
          </div>
          <div>
            <h1 className="text-3xl font-extrabold text-gray-900">{userProfile.username || 'User Profile'}</h1>
            <p className="text-sm font-medium text-indigo-600">UID: {userProfile.uid}</p>
          </div>
        </div>

        <div className="mt-5 pt-5 border-t border-gray-100">
          <h2 className="text-xl font-bold text-gray-800 mb-2">Bio:</h2>
          {isOwnProfile && isEditing ? (
            <div>
              <textarea
                className="w-full p-2 border border-indigo-300 rounded-lg resize-y min-h-[60px]"
                value={newBio}
                onChange={(e) => setNewBio(e.target.value)}
              />
              <div className="mt-2 space-x-2">
                <button
                  onClick={handleSaveBio}
                  className="bg-green-500 text-white py-1 px-3 rounded-full text-sm hover:bg-green-600 transition"
                  disabled={!newBio.trim()}
                >
                  Save
                </button>
                <button
                  onClick={() => setIsEditing(false)}
                  className="bg-gray-300 text-gray-800 py-1 px-3 rounded-full text-sm hover:bg-gray-400 transition"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <p className="text-gray-600 whitespace-pre-wrap">
              {userProfile.bio || (isOwnProfile ? "Click 'Edit Bio' to introduce yourself!" : "No bio available.")}
            </p>
          )}

          {isOwnProfile && !isEditing && (
            <button
              onClick={() => setIsEditing(true)}
              className="mt-3 text-indigo-600 hover:text-indigo-800 font-medium text-sm transition"
            >
              Edit Bio
            </button>
          )}

          <div className="mt-5 p-4 bg-indigo-50 rounded-lg border border-indigo-200">
            <p className="text-lg font-bold text-indigo-800">{userPosts.length} Posts</p>
          </div>
        </div>
      </div>

      <h2 className="text-2xl font-bold text-gray-800 mb-4 border-b pb-2">
        {isOwnProfile ? 'Your Recent Posts' : `${userProfile.username}'s Posts`}
      </h2>
      <PostFeed posts={userPosts} currentUserId={currentUserId} db={db} />
    </div>
  );
};

// Search View
const SearchView = ({ users, posts, setTargetUserProfile, setPage }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState([]);

  useEffect(() => {
    if (searchTerm.trim() === '') {
      setSearchResults([]);
      return;
    }

    const lowerCaseSearch = searchTerm.toLowerCase();
    const results = users.filter((u) => u.username.toLowerCase().includes(lowerCaseSearch));
    setSearchResults(results);
  }, [searchTerm, users]);

  const handleSelectUser = (user) => {
    setTargetUserProfile(user);
    setPage('target-profile');
  };

  return (
    <div className="max-w-3xl mx-auto">
      <h2 className="text-3xl font-extrabold text-indigo-700 mb-5">User Search</h2>
      <div className="relative mb-8 shadow-xl rounded-full">
        <input
          type="text"
          className="w-full p-4 pl-12 border-2 border-indigo-300 rounded-full focus:ring-indigo-500 focus:border-indigo-500 text-lg"
          placeholder="Search users by username..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
        <Search className="absolute left-4 top-1/2 transform -translate-y-1/2 w-6 h-6 text-indigo-400" />
      </div>

      <div className="space-y-3">
        {searchTerm.trim() === '' ? (
          <div className="p-6 text-center text-gray-500 bg-white rounded-xl shadow-md">
            Start typing a username to search.
          </div>
        ) : searchResults.length === 0 ? (
          <div className="p-6 text-center text-red-500 bg-white rounded-xl shadow-md">
            No users found matching "{searchTerm}".
          </div>
        ) : (
          searchResults.map((user) => (
            <div
              key={user.uid}
              className="flex items-center justify-between p-4 bg-white rounded-xl shadow-md cursor-pointer hover:bg-indigo-50 transition duration-150"
              onClick={() => handleSelectUser(user)}
            >
              <div className="flex items-center space-x-4">
                <div className="w-12 h-12 bg-indigo-500 text-white font-bold rounded-full flex items-center justify-center text-xl">
                  {user.username ? user.username[0].toUpperCase() : 'U'}
                </div>
                <div>
                  <p className="font-semibold text-gray-800 text-lg">{user.username}</p>
                  <p className="text-sm text-gray-500 truncate max-w-xs">{user.bio || 'No bio.'}</p>
                </div>
              </div>
              <button className="text-indigo-600 hover:text-indigo-800 font-medium transition">
                View Profile
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

// Authentication View (Login/Signup - Profile Creation)
const AuthView = ({ handleCreateProfile }) => {
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!username.trim()) {
      setError('Username is required.');
      return;
    }
    setError(null);
    setIsLoading(true);
    await handleCreateProfile(username.trim(), bio.trim());
    setIsLoading(false);
  };

  return (
    <div className="flex items-center justify-center min-h-screen bg-indigo-50 p-4">
      <div className="w-full max-w-md bg-white p-8 rounded-2xl shadow-2xl border border-indigo-200">
        <h1 className="text-4xl font-extrabold text-center text-indigo-700 mb-2">
          Unisphere
        </h1>
        <p className="text-center text-gray-500 mb-8">Welcome to your new social platform!</p>
        <p className="text-center text-sm text-gray-600 mb-6 border-b pb-4">
          Since you are signed in anonymously via the initial token, please create your profile to continue.
        </p>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="username" className="block text-sm font-medium text-gray-700">
              Username
            </label>
            <input
              id="username"
              type="text"
              className="mt-1 w-full p-3 border border-gray-300 rounded-lg focus:ring-indigo-500 focus:border-indigo-500"
              placeholder="Choose a unique name"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              disabled={isLoading}
            />
          </div>
          <div>
            <label htmlFor="bio" className="block text-sm font-medium text-gray-700">
              Bio (Optional)
            </label>
            <textarea
              id="bio"
              className="mt-1 w-full p-3 border border-gray-300 rounded-lg focus:ring-indigo-500 focus:border-indigo-500 resize-y"
              placeholder="Tell us about yourself!"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              disabled={isLoading}
            />
          </div>

          {error && <p className="text-red-500 text-sm">{error}</p>}

          <button
            type="submit"
            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-3 rounded-xl shadow-lg transition duration-300 disabled:opacity-50"
            disabled={!username.trim() || isLoading}
          >
            {isLoading ? 'Creating Profile...' : 'Sign Up / Create Profile'}
          </button>
        </form>
      </div>
    </div>
  );
};

// Navigation Bar
const NavBar = ({ username, currentPage, setPage, handleLogout }) => {
  const navItems = [
    { name: 'Home', page: 'home', Icon: HomeIcon },
    { name: 'Explore', page: 'explore', Icon: Compass },
    { name: 'Profile', page: 'profile', Icon: User },
    { name: 'Chat', page: 'chat', Icon: MessageSquare },
    { name: 'Search', page: 'search', Icon: Search },
  ];

  return (
    <nav className="bg-white shadow-xl sticky top-0 z-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between h-16">
          <div className="flex">
            <div className="flex-shrink-0 flex items-center">
              <span className="text-2xl font-extrabold text-indigo-600">Unisphere</span>
            </div>
            <div className="hidden sm:ml-6 sm:flex sm:space-x-4">
              {navItems.map(({ name, page, Icon }) => {
                const isActive = currentPage === page || (currentPage === 'target-profile' && page === 'search');
                return (
                  <button
                    key={page}
                    onClick={() => setPage(page)}
                    className={`inline-flex items-center px-3 pt-1 border-b-2 text-sm font-medium transition duration-150 ${
                      isActive
                        ? 'border-indigo-500 text-indigo-600'
                        : 'border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700'
                    }`}
                  >
                    <Icon className="w-5 h-5 mr-1" />
                    {name}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex items-center space-x-4">
            <span className="text-sm font-semibold text-gray-700 hidden sm:block">
              Welcome, {username}!
            </span>
            <button
              onClick={handleLogout}
              className="flex items-center bg-red-500 hover:bg-red-600 text-white font-semibold py-1 px-3 rounded-full transition duration-300 shadow-md"
            >
              <LogOut className="w-4 h-4 mr-1" />
              Logout
            </button>
          </div>
        </div>
      </div>
    </nav>
  );
};

// Main App Component
const App = () => {
  // --- Firebase/Auth States (Hooks 1-7) ---
  const [app, setApp] = useState(null);
  const [db, setDb] = useState(null);
  const [auth, setAuth] = useState(null);
  const [firebaseUser, setFirebaseUser] = useState(null); // Auth user object
  const [userProfile, setUserProfile] = useState(null); // Firestore profile data
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  
  // NEW STATE: Tracks when the asynchronous sign-in attempts have completed
  const [hasSignInAttemptFinished, setHasSignInAttemptFinished] = useState(false); 

  // --- App Data States (Hooks 8-13) ---
  const [currentPage, setCurrentPage] = useState('home'); // home, explore, profile, chat, search, target-profile
  const [posts, setPosts] = useState([]);
  const [users, setUsers] = useState([]); // All users for search/profiles
  const [messages, setMessages] = useState([]);
  const [targetUserProfile, setTargetUserProfile] = useState(null); // For viewing other profiles
  const [notification, setNotification] = useState({ message: '', isError: false, visible: false });

  const currentUserId = firebaseUser?.uid;
  const username = userProfile?.username;
  
  // Hook 14: This hook is correctly placed before conditional returns
  const paths = useMemo(() => getPaths(currentUserId), [currentUserId]);

  // Hook 15: Filter posts for the current user's feed (Home Page).
  const homeFeedPosts = useMemo(() => {
    // In a real app, this would be based on who the user follows. For now, it shows own posts.
    const followedUserIds = [currentUserId]; 
    return posts.filter(p => followedUserIds.includes(p.userId));
  }, [posts, currentUserId]);


  // Hook 16: Initial Firebase Setup and Auth Handler
  useEffect(() => {
    let authListenerUnsubscribe;

    // Determine if we are using the fallback config for messaging/warning
    const isUsingFallbackConfig = !HAS_VALID_ENV_CONFIG;

    try {
      if (Object.keys(firebaseConfig).length === 0) {
        console.error("Firebase: Config is empty. Cannot initialize.");
        setIsLoading(false);
        setIsAuthReady(true);
        setHasSignInAttemptFinished(true); // Stop loading if config is bad
        return;
      }
      
      console.log("Firebase: Initializing app...");
      const initializedApp = initializeApp(firebaseConfig);
      const initializedDb = getFirestore(initializedApp);
      const initializedAuth = getAuth(initializedApp);

      setApp(initializedApp);
      setDb(initializedDb);
      setAuth(initializedAuth);

      // 1. Set up Auth State Listener first. This will capture the result of signIn.
      authListenerUnsubscribe = onAuthStateChanged(initializedAuth, (user) => {
        if (user) {
            console.log(`Firebase Auth State Change: User signed in with UID: ${user.uid}`);
        } else {
            console.log("Firebase Auth State Change: User signed out/no user.");
        }
        setFirebaseUser(user);
        setIsAuthReady(true);
      });

      // 2. Authenticate using the custom token or anonymously with exponential backoff
      const signIn = async () => {
        const MAX_RETRIES = 3;
        let success = false;
        
        for (let i = 0; i < MAX_RETRIES; i++) {
          try {
            // New Logic: Always attempt anonymous sign-in first for robustness
            console.log(`Firebase: Attempting anonymous sign-in (Attempt ${i + 1}/${MAX_RETRIES})...`);
            await signInAnonymously(initializedAuth);
            
            // If anonymous sign-in succeeds, we are done.
            console.log("Firebase: Anonymous sign-in succeeded. Awaiting auth state confirmation...");
            success = true;
            break; 
          } catch (error) {
            // If anonymous sign-in fails, try with the custom token as a fallback on the next loop
            if (initialAuthToken && i < MAX_RETRIES - 1) {
              try {
                 console.log(`Firebase: Anonymous failed, trying custom token (Attempt ${i + 1}/${MAX_RETRIES})...`);
                 await signInWithCustomToken(initializedAuth, initialAuthToken);
                 console.log("Firebase: Custom token sign-in succeeded. Awaiting auth state confirmation...");
                 success = true;
                 break;
              } catch(tokenError) {
                 console.warn(`Firebase Custom Token Sign-In Failed (Attempt ${i + 1}). Error:`, tokenError.message);
              }
            }
            
            if (i < MAX_RETRIES - 1) {
              const delayTime = Math.pow(2, i) * 1000; // 1s, 2s, 4s delay
              console.warn(`Firebase Sign-In Failed (Attempt ${i + 1}). Retrying in ${delayTime / 1000}s. Error:`, error.message);
              await delay(delayTime);
            } else {
              console.error(`Firebase Sign-In Failed after ${MAX_RETRIES} attempts. Final Error:`, error);
            }
          }
        }
        
        // This is the critical final step: whether sign-in attempts succeeded or failed, 
        // the asynchronous work is complete.
        setHasSignInAttemptFinished(true);
        
        // If sign-in failed after all retries, also ensure isAuthReady is set to true
        // and isLoading is set to false to unblock the UI.
        if (!success) {
             setIsAuthReady(true);
             setIsLoading(false);
        }
      };
      
      signIn();

      return () => {
        if(authListenerUnsubscribe) authListenerUnsubscribe();
      };
    } catch (e) {
      console.error("Failed to initialize Firebase:", e);
      setIsLoading(false);
      setIsAuthReady(true);
      setHasSignInAttemptFinished(true);
    }
  }, []);
  
  // Combine the loading states cleanly
  useEffect(() => {
    if (isAuthReady && hasSignInAttemptFinished) {
      setIsLoading(false);
    }
  }, [isAuthReady, hasSignInAttemptFinished]);


  // Hook 17: Firestore Listeners (Run when Auth is ready and user is signed in)
  useEffect(() => {
    // Only proceed if DB is initialized, Auth is confirmed ready, and a user is signed in
    if (!db || !isAuthReady || !currentUserId) return;
    
    console.log("Firestore: Starting data listeners...");

    // Listener 1: Get/Set Current User Profile
    const userRef = doc(db, paths.currentUserDoc);
    const unsubscribeUser = onSnapshot(userRef, (docSnap) => {
      if (docSnap.exists()) {
        console.log("Firestore: User profile loaded.");
        setUserProfile({ uid: currentUserId, ...docSnap.data() });
      } else {
        console.log("Firestore: User profile NOT found. Redirecting to creation screen.");
        setUserProfile(null); // Profile creation needed
      }
    }, (error) => {
      console.error("Error fetching user profile:", error);
    });

    // Listener 2: Get All Users (for search)
    const usersQuery = query(collection(db, paths.userCollection));
    const unsubscribeUsers = onSnapshot(usersQuery, (snapshot) => {
      const allUsers = snapshot.docs.map(doc => ({ uid: doc.id, ...doc.data() }));
      setUsers(allUsers);
    }, (error) => {
      console.error("Error fetching all users:", error);
    });

    // Listener 3: Get All Posts
    const postsQuery = query(collection(db, paths.postsCollection));
    const unsubscribePosts = onSnapshot(postsQuery, (snapshot) => {
      const allPosts = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setPosts(allPosts);
    }, (error) => {
      console.error("Error fetching posts:", error);
    });

    // Listener 4: Get All Messages (Global Chat)
    const messagesQuery = query(collection(db, paths.messagesCollection));
    const unsubscribeMessages = onSnapshot(messagesQuery, (snapshot) => {
      const allMessages = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setMessages(allMessages);
    }, (error) => {
      console.error("Error fetching messages:", error);
    });

    return () => {
      console.log("Firestore: Cleaning up data listeners.");
      unsubscribeUser();
      unsubscribeUsers();
      unsubscribePosts();
      unsubscribeMessages();
    };
  }, [db, isAuthReady, currentUserId, paths.currentUserDoc, paths.userCollection, paths.postsCollection, paths.messagesCollection]);

  // Hook 18: Notification Handler
  useEffect(() => {
    if (notification.visible) {
      const timer = setTimeout(() => {
        setNotification({ ...notification, visible: false });
      }, 4000);
      return () => clearTimeout(timer);
    }
  }, [notification]);

  // --- Auth/Profile Handlers ---

  const handleCreateProfile = async (newUsername, newBio) => {
    if (!currentUserId || !db) return;

    const userRef = doc(db, paths.currentUserDoc);
    const timestamp = serverTimestamp();

    const newUserProfile = {
      username: newUsername,
      bio: newBio,
      joined: timestamp,
    };

    try {
      await setDoc(userRef, newUserProfile);
      setNotification({ message: 'Profile created successfully! Welcome to Unisphere.', isError: false, visible: true });
    } catch (error) {
      console.error('Error creating user profile:', error);
      setNotification({ message: 'Failed to create profile. Try again.', isError: true, visible: true });
    }
  };

  const handleLogout = async () => {
    if (!auth) return;
    try {
      await signOut(auth);
      setUserProfile(null);
      setCurrentPage('home'); // Reset view
      setNotification({ message: 'Logged out successfully.', isError: false, visible: true });
    } catch (error) {
      console.error('Error logging out:', error);
    }
  };

  const handlePostCreated = (message, isError = false) => {
    setNotification({ message, isError, visible: true });
    setCurrentPage('home'); // Move to home page to see new post
  };

  // --- Navigation Handler ---
  const setPage = (page) => {
    setCurrentPage(page);
    // When navigating away from a target profile, clear it.
    if (page !== 'target-profile' && page !== 'search') {
      setTargetUserProfile(null);
    }
  };


  // --- Loading / Unauthenticated / Auth State Check ---

  if (isLoading || !isAuthReady || !hasSignInAttemptFinished) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-indigo-50">
        <div className="flex flex-col items-center">
          <div className="animate-spin rounded-full h-16 w-16 border-t-4 border-b-4 border-indigo-500"></div>
          <p className="mt-4 text-indigo-600 font-semibold">Initializing Unisphere...</p>
        </div>
      </div>
    );
  }

  // If authenticated but profile doesn't exist, force profile creation
  if (currentUserId && !userProfile) {
    return <AuthView handleCreateProfile={handleCreateProfile} />;
  }

  // If not authenticated (and profile needed), we should show a fallback.
  if (!currentUserId) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-indigo-50">
        <div className="text-center p-8 bg-white rounded-xl shadow-xl">
          <p className="text-gray-600 mb-4">Authentication failed or user logged out. Please refresh to start the sign-in process.</p>
          {!HAS_VALID_ENV_CONFIG && (
            <p className="text-sm text-red-500 mt-4 border-t pt-3">
              <span className="font-bold">Warning:</span> Using the fallback Firebase configuration. If you are running locally, ensure you replace the placeholders in `FALLBACK_FIREBASE_CONFIG` with your actual credentials.
            </p>
          )}
        </div>
      </div>
    );
  }

  // --- Main Logged-In Application Layout ---

  // All posts for the Explore Page
  const explorePosts = posts;

  // Determine which component to render for the main content area
  const renderPage = () => {
    switch (currentPage) {
      case 'explore':
        return <PostFeed posts={explorePosts} currentUserId={currentUserId} db={db} title="Explore Global Feed" />;
      case 'profile':
        return <ProfileView userProfile={userProfile} currentUserId={currentUserId} posts={posts} isOwnProfile={true} db={db} />;
      case 'chat':
        return <ChatView currentUserId={currentUserId} username={username} db={db} messages={messages} />;
      case 'search':
        return <SearchView users={users} posts={posts} setTargetUserProfile={setTargetUserProfile} setPage={setPage} />;
      case 'target-profile':
        if (targetUserProfile) {
          return <ProfileView userProfile={targetUserProfile} currentUserId={currentUserId} posts={posts} isOwnProfile={targetUserProfile.uid === currentUserId} db={db} />;
        }
        return <div className="text-center p-8 text-gray-500">User profile not selected.</div>;
      case 'home':
      default:
        // Home page: Create post + Feed
        return (
          <>
            <CreatePostForm currentUserId={currentUserId} username={username} db={db} onPostCreated={handlePostCreated} />
            <PostFeed posts={homeFeedPosts} currentUserId={currentUserId} db={db} title="Your Home Feed" />
          </>
        );
    }
  };

  return (
    <div className="min-h-screen bg-gray-100 font-sans">
      <NavBar username={username} currentPage={currentPage} setPage={setPage} handleLogout={handleLogout} />

      <main className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8">
        <div className="flex flex-col lg:flex-row lg:space-x-8 h-full">
          {/* Main Content Area */}
          <div className="lg:w-3/4 w-full flex-grow">
            {renderPage()}
          </div>

          {/* Sidebar - Quick Profile (Optional, for large screens) */}
          <div className="lg:w-1/4 w-full mt-8 lg:mt-0 lg:sticky lg:top-20 self-start">
            <div className="bg-white p-6 rounded-xl shadow-lg border border-indigo-100">
              <h3 className="text-lg font-bold text-indigo-700 mb-4">Your Unisphere ID</h3>
              <div className="flex flex-col items-center">
                <div className="w-16 h-16 bg-indigo-500 text-white font-extrabold text-2xl rounded-full flex items-center justify-center mb-3">
                  {username ? username[0].toUpperCase() : 'U'}
                </div>
                <p className="text-xl font-semibold text-gray-800">{username}</p>
                <p className="text-xs text-gray-500 mt-1 break-all">UID: {currentUserId}</p>
                <button
                  onClick={() => setPage('profile')}
                  className="mt-4 bg-indigo-100 text-indigo-600 hover:bg-indigo-200 py-1 px-4 rounded-full text-sm font-medium transition"
                >
                  View My Profile
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Global Notification/Message Box */}
      {notification.visible && (
        <div
          className={`fixed bottom-4 right-4 p-4 rounded-lg shadow-2xl transition-all duration-300 transform ${
            notification.isError ? 'bg-red-500' : 'bg-green-500'
          } text-white font-medium z-50`}
          onClick={() => setNotification({ ...notification, visible: false })}
        >
          {notification.message}
        </div>
      )}
    </div>
  );
};

export default App;
